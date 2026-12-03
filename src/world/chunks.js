// =============================================================================
// LEARN: Chunked, infinite worlds. We can't build an infinite mesh, so the
// world is cut into square chunks. Every frame we:
//   1. work out which chunks *should* exist (a circle around the player),
//   2. ask workers to build missing ones, nearest first,
//   3. throw away chunks that fell far behind (freeing GPU memory).
// Fog hides the edge where the world simply stops.
// =============================================================================
import * as THREE from 'three';
import { CHUNK_SIZE } from './terrain.js';
import { createProps, buildInstances } from './props.js';
import { landmarkInChunk, buildLandmark } from './landmarks.js';

const MAX_IN_FLIGHT = 4;

export class ChunkManager {
  constructor(scene, terrain, radius = 6) {
    this.scene = scene;
    this.terrain = terrain;
    this.radius = radius;
    this.loaded = new Map();   // key → THREE.Group
    this.pending = new Set();  // keys being built right now
    this.terrainMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    this.props = createProps();

    const workerCount = Math.min(4, Math.max(2, (navigator.hardwareConcurrency || 4) - 2));
    this.workers = Array.from({ length: workerCount }, () => {
      const w = new Worker(new URL('./chunkWorker.js', import.meta.url), { type: 'module' });
      w.onmessage = (e) => this.onBuilt(e.data);
      w.postMessage({ type: 'init', seed: terrain.seed });
      return w;
    });
    this.nextWorker = 0;
  }

  key(cx, cz) { return cx + ',' + cz; }

  update(pos) {
    const ccx = Math.floor(pos.x / CHUNK_SIZE);
    const ccz = Math.floor(pos.z / CHUNK_SIZE);
    const R = this.radius;

    // 1) Which chunks do we want? Sorted nearest-first.
    const wanted = [];
    for (let dz = -R; dz <= R; dz++) {
      for (let dx = -R; dx <= R; dx++) {
        const d2 = dx * dx + dz * dz;
        if (d2 <= R * R) wanted.push([ccx + dx, ccz + dz, d2]);
      }
    }
    wanted.sort((a, b) => a[2] - b[2]);

    // 2) Request the missing ones.
    for (const [cx, cz] of wanted) {
      if (this.pending.size >= MAX_IN_FLIGHT) break;
      const k = this.key(cx, cz);
      if (this.loaded.has(k) || this.pending.has(k)) continue;
      this.pending.add(k);
      this.workers[this.nextWorker].postMessage({ type: 'build', cx, cz });
      this.nextWorker = (this.nextWorker + 1) % this.workers.length;
    }

    // 3) Unload far chunks (with a little slack so they don't flicker at the border).
    const limit = (R + 1.5) * (R + 1.5);
    for (const [k, group] of this.loaded) {
      const dx = group.userData.cx - ccx, dz = group.userData.cz - ccz;
      if (dx * dx + dz * dz > limit) this.unload(k, group);
    }
  }

  onBuilt({ cx, cz, positions, normals, colors, scatter }) {
    const k = this.key(cx, cz);
    this.pending.delete(k);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeBoundingSphere();

    const ground = new THREE.Mesh(geo, this.terrainMaterial);
    ground.castShadow = true;
    ground.receiveShadow = true;

    const group = new THREE.Group();
    group.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    group.userData = { cx, cz };
    group.add(ground);
    for (const mesh of buildInstances(this.props, scatter)) group.add(mesh);

    const lm = landmarkInChunk(cx, cz, this.terrain);
    if (lm) group.add(buildLandmark(lm, this.terrain.groundHeight, cx * CHUNK_SIZE, cz * CHUNK_SIZE));

    this.loaded.set(k, group);
    this.scene.add(group);
  }

  unload(k, group) {
    this.scene.remove(group);
    group.traverse((obj) => {
      if (obj.isInstancedMesh) obj.dispose();          // shared geometry stays
      else if (obj.isMesh) obj.geometry.dispose();     // terrain & landmark geometry
    });
    this.loaded.delete(k);
  }

  get count() { return this.loaded.size; }
}
