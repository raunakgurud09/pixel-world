// =============================================================================
// LEARN: Web Workers. Building a chunk means thousands of noise samples, and
// doing that on the main thread would make the game stutter every time you
// cross into new land. A worker runs on another CPU core. We send it a chunk
// coordinate; it sends back raw Float32Arrays ready to hand to the GPU.
// "Transferable" arrays are moved, not copied, so the hand-off is free.
// =============================================================================
import { createTerrain, hash2, CHUNK_SIZE, CHUNK_RES, CELL } from './terrain.js';

let terrain = null;
let seed = 0;

self.onmessage = (e) => {
  const msg = e.data;
  if (msg.type === 'init') {
    seed = msg.seed;
    terrain = createTerrain(seed);
    return;
  }
  if (msg.type === 'build') {
    const result = buildChunk(msg.cx, msg.cz);
    self.postMessage(result, [result.positions.buffer, result.normals.buffer, result.colors.buffer, result.scatter.buffer]);
  }
};

function buildChunk(cx, cz) {
  const N = CHUNK_RES;
  const x0 = cx * CHUNK_SIZE, z0 = cz * CHUNK_SIZE;

  // 1) Sample the height at every grid corner once.
  const heights = new Float32Array((N + 1) * (N + 1));
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      heights[i + j * (N + 1)] = terrain.height(x0 + i * CELL, z0 + j * CELL);
    }
  }

  // 2) Two triangles per grid cell. "Non-indexed" (every triangle has its own
  //    3 vertices) so each triangle gets one flat color and one flat normal:
  //    that's the faceted low-poly look.
  const triCount = N * N * 2;
  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const colors = new Float32Array(triCount * 9);
  let o = 0;

  const emit = (ax, ay, az, bx, by, bz, cxv, cy, cz2) => {
    // Face normal = cross product of two edges.
    const ux = bx - ax, uy = by - ay, uz = bz - az;
    const vx = cxv - ax, vy = cy - ay, vz = cz2 - az;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    const mx = (ax + bx + cxv) / 3 + x0, mz = (az + bz + cz2) / 3 + z0, my = (ay + by + cy) / 3;
    const m = terrain.moisture(mx, mz);
    const jitter = hash2(Math.floor(mx * 3), Math.floor(mz * 3), seed);
    const [r, g, b] = terrain.colorAt(mx, mz, my, m, ny, jitter);

    const verts = [ax, ay, az, bx, by, bz, cxv, cy, cz2];
    for (let k = 0; k < 3; k++) {
      positions[o] = verts[k * 3]; positions[o + 1] = verts[k * 3 + 1]; positions[o + 2] = verts[k * 3 + 2];
      normals[o] = nx; normals[o + 1] = ny; normals[o + 2] = nz;
      colors[o] = r; colors[o + 1] = g; colors[o + 2] = b;
      o += 3;
    }
  };

  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const xa = i * CELL, xb = (i + 1) * CELL, za = j * CELL, zb = (j + 1) * CELL;
      const ha = heights[i + j * (N + 1)];
      const hb = heights[i + 1 + j * (N + 1)];
      const hc = heights[i + (j + 1) * (N + 1)];
      const hd = heights[i + 1 + (j + 1) * (N + 1)];
      // Corners: a=(xa,za) b=(xb,za) c=(xa,zb) d=(xb,zb). Diagonal runs b→c.
      emit(xa, ha, za, xa, hc, zb, xb, hb, za); // a, c, b  (counter-clockwise from above)
      emit(xb, hb, za, xa, hc, zb, xb, hd, zb); // b, c, d
    }
  }

  // 3) Scatter trees and rocks. Each 3.2-unit cell rolls its own (seeded) dice,
  //    so the forest is identical every visit, regardless of load order.
  const scatter = [];
  const STEP = 3.2;
  const cells = Math.round(CHUNK_SIZE / STEP);
  for (let gz = 0; gz < cells; gz++) {
    for (let gx = 0; gx < cells; gx++) {
      const ix = cx * cells + gx, iz = cz * cells + gz; // global cell index
      const r1 = hash2(ix, iz, seed);
      const r2 = hash2(ix + 9137, iz - 4211, seed);
      const r3 = hash2(ix - 777, iz + 31337, seed);
      const lx = (gx + 0.15 + r2 * 0.7) * STEP, lz = (gz + 0.15 + r3 * 0.7) * STEP;
      const wx = x0 + lx, wz = z0 + lz;

      const h = terrain.height(wx, wz);
      if (h < 1.8) continue; // no trees on beaches or underwater
      const dx = terrain.height(wx + 1, wz) - terrain.height(wx - 1, wz);
      const dz = terrain.height(wx, wz + 1) - terrain.height(wx, wz - 1);
      const slopeY = 2 / Math.sqrt(dx * dx + 4 + dz * dz);
      const m = terrain.moisture(wx, wz);
      const y = terrain.groundHeight(wx, wz);

      // Trees
      let treeChance = m > 0.22 ? 0.5 : m < -0.25 ? 0.025 : 0.07;
      if (h > 44 || slopeY < 0.8) treeChance = 0;
      else if (h > 30) treeChance *= 0.5;

      if (r1 < treeChance) {
        const type = h > 24 || m > 0.4 ? 0 : 1; // 0 = pine, 1 = round tree
        const scale = type === 0 ? 0.9 + r2 * 0.9 : 0.85 + r3 * 0.6;
        scatter.push(type, lx, y - 0.2, lz, scale, r2 * Math.PI * 2);
        continue;
      }
      // Rocks (more of them up in the mountains)
      const rockChance = 0.012 + (h > 30 ? 0.05 : 0);
      if (r1 > 1 - rockChance) {
        scatter.push(2, lx, y - 0.3, lz, 0.6 + r3 * 1.8, r2 * Math.PI * 2);
      }
    }
  }

  return { cx, cz, positions, normals, colors, scatter: new Float32Array(scatter) };
}
