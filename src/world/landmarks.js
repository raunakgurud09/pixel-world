// =============================================================================
// Landmarks: rare, hand-shaped things to discover. The world is split into
// regions of 4x4 chunks; each region rolls (with the seed) whether it has a
// landmark, which kind, and where. Because it's a pure function of the region
// coordinate, we can ask "where's the nearest landmark?" without loading
// anything — that's what powers the compass.
// =============================================================================
import * as THREE from 'three';
import { hash2, CHUNK_SIZE } from './terrain.js';

const REGION = 4; // chunks per region side
export const LANDMARK_NAMES = {
  stones: 'STANDING STONES',
  ruins: 'OLD RUINS',
  glowtree: 'GLOWING TREE',
  obelisk: 'OBELISK',
};
const TYPES = Object.keys(LANDMARK_NAMES);

const cache = new Map();

export function landmarkForRegion(rx, rz, terrain) {
  const key = rx + ',' + rz;
  if (cache.has(key)) return cache.get(key);

  const r = (k) => hash2(rx * 7 + k * 101, rz * 13 - k * 57, terrain.seed + 999);
  let result = null;
  if (r(1) < 0.8) {
    const span = REGION * CHUNK_SIZE;
    const wx = rx * span + 40 + r(2) * (span - 80);
    const wz = rz * span + 40 + r(3) * (span - 80);
    const y = terrain.groundHeight(wx, wz);
    const type = TYPES[Math.floor(r(4) * TYPES.length)];
    const okHeight = type === 'obelisk' ? y > 2.5 : y > 2.5 && y < 34;
    if (okHeight) {
      result = {
        type, wx, wz, y,
        rot: r(5) * Math.PI * 2,
        cx: Math.floor(wx / CHUNK_SIZE),
        cz: Math.floor(wz / CHUNK_SIZE),
      };
    }
  }
  cache.set(key, result);
  return result;
}

export function landmarkInChunk(cx, cz, terrain) {
  const lm = landmarkForRegion(Math.floor(cx / REGION), Math.floor(cz / REGION), terrain);
  return lm && lm.cx === cx && lm.cz === cz ? lm : null;
}

export function nearestLandmark(x, z, terrain, exclude) {
  const span = REGION * CHUNK_SIZE;
  const rx0 = Math.floor(x / span), rz0 = Math.floor(z / span);
  let best = null, bestD = Infinity;
  for (let dz = -3; dz <= 3; dz++) {
    for (let dx = -3; dx <= 3; dx++) {
      const lm = landmarkForRegion(rx0 + dx, rz0 + dz, terrain);
      if (!lm || exclude.has(lm.wx + ',' + lm.wz)) continue;
      const d = Math.hypot(lm.wx - x, lm.wz - z);
      if (d < bestD) { bestD = d; best = lm; }
    }
  }
  return best ? { ...best, distance: bestD } : null;
}

// ---------------------------------------------------------------------------
// Meshes
// ---------------------------------------------------------------------------
const mats = {
  stone: new THREE.MeshLambertMaterial({ color: '#9a9aa6', flatShading: true }),
  ruin: new THREE.MeshLambertMaterial({ color: '#c9bfa8', flatShading: true }),
  dark: new THREE.MeshLambertMaterial({ color: '#25222f', flatShading: true }),
  // MeshBasicMaterial ignores lighting, so these "glow" at night.
  glow: new THREE.MeshBasicMaterial({ color: '#ff8ad8' }),
  glow2: new THREE.MeshBasicMaterial({ color: '#ffc2f0' }),
  glowTrunk: new THREE.MeshBasicMaterial({ color: '#f4e9ff' }),
  rune: new THREE.MeshBasicMaterial({ color: '#73eff7' }),
};

function add(group, geo, mat, x, y, z, ry = 0, rz = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(0, ry, rz);
  m.castShadow = true;
  m.receiveShadow = true;
  group.add(m);
  return m;
}

// Build a landmark. `ground(x, z)` returns world ground height; positions are
// relative to the chunk origin (ox, oz).
export function buildLandmark(lm, ground, ox, oz) {
  const g = new THREE.Group();
  const lx = lm.wx - ox, lz = lm.wz - oz;
  const at = (dx, dz) => ground(lm.wx + dx, lm.wz + dz);
  const rnd = (i) => hash2(Math.floor(lm.wx) + i, Math.floor(lm.wz) - i, 7);

  if (lm.type === 'stones') {
    const n = 9, R = 8;
    for (let i = 0; i < n; i++) {
      const a = lm.rot + (i / n) * Math.PI * 2;
      const dx = Math.cos(a) * R, dz = Math.sin(a) * R;
      const h = 4 + rnd(i) * 3;
      add(g, new THREE.BoxGeometry(1.4, h, 0.9), mats.stone, lx + dx, at(dx, dz) + h / 2 - 0.6, lz + dz, -a, (rnd(i + 20) - 0.5) * 0.25);
    }
    add(g, new THREE.BoxGeometry(2.2, 1.2, 2.2), mats.stone, lx, at(0, 0) + 0.3, lz, lm.rot); // altar
  }

  if (lm.type === 'ruins') {
    for (let i = 0; i < 8; i++) {
      const a = lm.rot + (i / 8) * Math.PI * 2;
      const dx = Math.cos(a) * 9, dz = Math.sin(a) * 6;
      const broken = rnd(i) < 0.5;
      const h = broken ? 2 + rnd(i + 5) * 4 : 9;
      add(g, new THREE.CylinderGeometry(0.7, 0.8, h, 6), mats.ruin, lx + dx, at(dx, dz) + h / 2 - 0.4, lz + dz);
      if (broken && rnd(i + 9) < 0.6) {
        // a fallen chunk of column lying next to it
        add(g, new THREE.CylinderGeometry(0.7, 0.7, 3, 6), mats.ruin, lx + dx * 1.3, at(dx * 1.3, dz * 1.3) + 0.4, lz + dz * 1.3, a, Math.PI / 2);
      }
    }
    add(g, new THREE.BoxGeometry(14, 0.6, 9), mats.ruin, lx, at(0, 0) + 0.1, lz, lm.rot);
  }

  if (lm.type === 'glowtree') {
    const base = at(0, 0) - 0.3;
    add(g, new THREE.CylinderGeometry(0.6, 1.1, 8, 6), mats.glowTrunk, lx, base + 4, lz);
    const blobs = [[0, 9, 0, 4], [2.6, 8, 1, 2.6], [-2.4, 8.4, -1.2, 2.8], [0.6, 11.2, -0.8, 2.4], [-0.8, 7.6, 2.4, 2.2]];
    blobs.forEach(([x, y, z, r], i) => add(g, new THREE.IcosahedronGeometry(r, 0), i % 2 ? mats.glow2 : mats.glow, lx + x, base + y, lz + z, i));
  }

  if (lm.type === 'obelisk') {
    const base = at(0, 0) - 1;
    add(g, new THREE.BoxGeometry(3, 30, 3), mats.dark, lx, base + 15, lz, lm.rot);
    add(g, new THREE.ConeGeometry(2.1, 3, 4), mats.dark, lx, base + 31.5, lz, lm.rot + Math.PI / 4);
    for (let i = 0; i < 5; i++) {
      add(g, new THREE.BoxGeometry(3.1, 0.35, 3.1), mats.rune, lx, base + 5 + i * 5, lz, lm.rot);
    }
  }

  return g;
}
