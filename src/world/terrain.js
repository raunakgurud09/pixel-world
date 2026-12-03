// =============================================================================
// Terrain: the "rules of the world". Pure functions, no three.js, so the exact
// same code runs on the main thread (player physics) and in Web Workers
// (building chunk meshes). Same seed → same world, everywhere.
// =============================================================================
import { createNoise2D } from 'simplex-noise';

export const CHUNK_SIZE = 64;              // world units per chunk side
export const CHUNK_RES = 32;               // grid cells per chunk side
export const CELL = CHUNK_SIZE / CHUNK_RES; // 2 units between grid points
export const WATER_LEVEL = 0;

// --- Small deterministic random helpers -----------------------------------

// Seeded PRNG (mulberry32): same seed → same sequence of numbers.
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash two integers + seed into [0, 1). Used for "is there a tree in this cell?"
// style decisions that must be stable no matter what order chunks load in.
export function hash2(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export const smoothstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

// Colors are written in sRGB hex (what designers use) but lighting math needs
// linear values, so we convert once up front.
function hexToLinear(hex) {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
  return [f((n >> 16) & 255), f((n >> 8) & 255), f(n & 255)];
}
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const COL = {
  seabed: hexToLinear('#8c7a5a'),
  deep: hexToLinear('#4a4a5a'),
  sand: hexToLinear('#e3cf96'),
  grass: hexToLinear('#6db04f'),
  lush: hexToLinear('#3f8f3d'),
  forest: hexToLinear('#2f6e38'),
  dry: hexToLinear('#b8b25e'),
  rock: hexToLinear('#8a8794'),
  darkRock: hexToLinear('#615d6c'),
  snow: hexToLinear('#f1f3f8'),
};

// =============================================================================
// LEARN: Fractal noise ("fBm"). One layer of simplex noise gives smooth blobs.
// Stack several layers ("octaves"), each at double the frequency and half the
// strength, and you get natural-looking detail at every scale.
// Ridged noise (1 - |noise|) turns smooth hills into sharp mountain crests.
// =============================================================================
export function createTerrain(seed) {
  const rng = mulberry32(seed);
  const nContinent = createNoise2D(rng);
  const nHills = createNoise2D(rng);
  const nRidge = createNoise2D(rng);
  const nMoist = createNoise2D(rng);
  const nSnow = createNoise2D(rng);

  function fbm(noise, x, z, octaves) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * freq, z * freq);
      norm += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return sum / norm;
  }

  function ridged(noise, x, z, octaves) {
    let amp = 1, freq = 1, sum = 0, norm = 0;
    for (let i = 0; i < octaves; i++) {
      let v = 1 - Math.abs(noise(x * freq, z * freq));
      v *= v;
      sum += amp * v;
      norm += amp;
      amp *= 0.5;
      freq *= 2.1;
    }
    return sum / norm;
  }

  // The actual shape of the world.
  function height(x, z) {
    const continent = fbm(nContinent, x * 0.0011, z * 0.0011, 4); // land vs sea
    const hills = fbm(nHills, x * 0.0055, z * 0.0055, 4);         // rolling detail
    const ridge = ridged(nRidge, x * 0.0026, z * 0.0026, 5);       // mountain crests
    const mountainMask = smoothstep(0.05, 0.45, continent);         // mountains only inland
    return continent * 28 + 4 + hills * 7 + ridge * ridge * 85 * mountainMask;
  }

  function moisture(x, z) {
    return fbm(nMoist, x * 0.0018, z * 0.0018, 3);
  }

  // The mesh is made of flat triangles on a 2-unit grid, so the *visible*
  // ground is a linear interpolation of the grid corners, not the smooth noise.
  // Walking uses this so your feet sit exactly on the triangles you see.
  function groundHeight(x, z) {
    const gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
    const x0 = gx * CELL, z0 = gz * CELL;
    const u = (x - x0) / CELL, v = (z - z0) / CELL;
    const ha = height(x0, z0), hb = height(x0 + CELL, z0);
    const hc = height(x0, z0 + CELL), hd = height(x0 + CELL, z0 + CELL);
    // Same diagonal split as the mesh (see chunkWorker.js).
    if (u + v <= 1) return ha + (hb - ha) * u + (hc - ha) * v;
    return hd + (hc - hd) * (1 - u) + (hb - hd) * (1 - v);
  }

  // Biomes: decided by height, moisture and steepness (slopeY = normal's up component).
  function biome(h, m, slopeY) {
    if (h < WATER_LEVEL - 0.3) return 'OCEAN';
    if (h < 1.6) return 'BEACH';
    if (slopeY < 0.72) return 'CLIFFS';
    if (h > 56) return 'SNOWY PEAKS';
    if (h > 36) return 'HIGHLANDS';
    if (m > 0.22) return 'FOREST';
    if (m < -0.36) return 'DRYLANDS';
    return 'MEADOW';
  }

  function colorAt(x, z, h, m, slopeY, jitter) {
    let c;
    if (h < WATER_LEVEL - 0.3) {
      c = mix3(COL.seabed, COL.deep, smoothstep(0, 14, -h));
    } else if (h < 1.6) {
      c = COL.sand;
    } else if (slopeY < 0.72) {
      c = mix3(COL.rock, COL.darkRock, smoothstep(0.72, 0.4, slopeY));
    } else {
      const snowLine = 56 + nSnow(x * 0.01, z * 0.01) * 6;
      if (h > snowLine) {
        c = COL.snow;
      } else {
        let g;
        if (m > 0.22) g = mix3(COL.lush, COL.forest, smoothstep(0.22, 0.45, m));
        else if (m < -0.25) g = mix3(COL.grass, COL.dry, smoothstep(-0.25, -0.45, m));
        else g = mix3(COL.grass, COL.lush, smoothstep(-0.1, 0.22, m));
        // Fade grass into bare rock as you climb.
        c = mix3(g, COL.rock, smoothstep(34, 50, h));
      }
    }
    // Tiny per-triangle brightness variation reads as "texture" once pixelated.
    const k = 0.92 + jitter * 0.14;
    return [c[0] * k, c[1] * k, c[2] * k];
  }

  function biomeAt(x, z) {
    const h = groundHeight(x, z);
    const dx = height(x + 1, z) - height(x - 1, z);
    const dz = height(x, z + 1) - height(x, z - 1);
    const slopeY = 2 / Math.sqrt(dx * dx + 4 + dz * dz);
    return biome(h, moisture(x, z), slopeY);
  }

  return { seed, height, moisture, groundHeight, colorAt, biome, biomeAt };
}
