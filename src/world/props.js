// =============================================================================
// Trees and rocks, built from primitive shapes merged into one geometry each.
// LEARN: Instancing. A forest has tens of thousands of trees. Drawing each one
// separately would mean tens of thousands of draw calls (slow). With an
// InstancedMesh, the GPU draws the same geometry many times in ONE call, each
// copy with its own position/rotation/scale matrix.
// =============================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Give every vertex of a geometry the same color (used as a "vertex color").
function paint(geometry, hex) {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  geo.deleteAttribute('uv');
  const c = new THREE.Color(hex);
  const arr = new Float32Array(geo.attributes.position.count * 3);
  for (let i = 0; i < arr.length; i += 3) { arr[i] = c.r; arr[i + 1] = c.g; arr[i + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}

function pine() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.18, 0.26, 1.4, 5).translate(0, 0.7, 0), '#6b4a2e'),
    paint(new THREE.ConeGeometry(1.4, 2.3, 6).translate(0, 2.1, 0), '#2d6a3e'),
    paint(new THREE.ConeGeometry(1.05, 1.9, 6).translate(0, 3.1, 0), '#347a45'),
    paint(new THREE.ConeGeometry(0.65, 1.6, 6).translate(0, 4.0, 0), '#3d8a4c'),
  ]);
}

function roundTree() {
  return mergeGeometries([
    paint(new THREE.CylinderGeometry(0.2, 0.3, 1.9, 5).translate(0, 0.95, 0), '#71502f'),
    paint(new THREE.IcosahedronGeometry(1.5, 0).translate(0, 2.9, 0), '#4f9a3a'),
    paint(new THREE.IcosahedronGeometry(0.95, 0).translate(0.8, 3.5, 0.3), '#5cae44'),
  ]);
}

function rock() {
  return paint(new THREE.DodecahedronGeometry(0.9, 0).scale(1, 0.65, 1).translate(0, 0.25, 0), '#8b8f99');
}

export function createProps() {
  return {
    geometries: [pine(), roundTree(), rock()],
    material: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
  };
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _c = new THREE.Color();

// Turn the worker's flat [type, x, y, z, scale, rot, ...] list into InstancedMeshes.
export function buildInstances(props, scatter) {
  const counts = [0, 0, 0];
  for (let i = 0; i < scatter.length; i += 6) counts[scatter[i]]++;

  const meshes = counts.map((count, type) => {
    if (count === 0) return null;
    const mesh = new THREE.InstancedMesh(props.geometries[type], props.material, count);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.count = 0;
    return mesh;
  });

  for (let i = 0; i < scatter.length; i += 6) {
    const type = scatter[i];
    const mesh = meshes[type];
    const scale = scatter[i + 4];
    _p.set(scatter[i + 1], scatter[i + 2], scatter[i + 3]);
    _q.setFromEuler(_e.set(0, scatter[i + 5], 0));
    _s.set(scale, scale * (type === 2 ? 1 : 0.9 + (scale % 0.2)), scale);
    _m.compose(_p, _q, _s);
    mesh.setMatrixAt(mesh.count, _m);
    // Slight per-instance tint so a forest isn't a copy-paste wall of green.
    const t = 0.82 + ((scale * 7.31) % 0.3);
    mesh.setColorAt(mesh.count, _c.setRGB(t, t * (0.97 + (scale % 0.05)), t * 0.95));
    mesh.count++;
  }

  return meshes.filter(Boolean).map((m) => {
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    m.computeBoundingSphere(); // needed so off-screen chunks get culled
    return m;
  });
}
