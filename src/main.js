// =============================================================================
// PIXEL WORLD — entry point. Sets up the renderer, wires every system together
// and runs the frame loop. Each system lives in its own file; search the
// project for "LEARN:" to find the explanations.
// =============================================================================
import * as THREE from 'three';
import { createTerrain } from './world/terrain.js';
import { ChunkManager } from './world/chunks.js';
import { nearestLandmark, LANDMARK_NAMES } from './world/landmarks.js';
import { DayCycle } from './daycycle.js';
import { createSky } from './sky.js';
import { createWater } from './water.js';
import { createParticles } from './particles.js';
import { createPost } from './post.js';
import { Player } from './player.js';

// --- Seed: from the URL (?seed=123) so a world can be shared, or random ------
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed')) || Math.floor(Math.random() * 99999) + 1;
history.replaceState(null, '', '?seed=' + seed);

// --- Renderer ----------------------------------------------------------------
const canvas = document.getElementById('world');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#000000', 70, 340);
const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 1200);

const post = createPost();
const PIXEL_HEIGHTS = [144, 216, 300];
let pixelIndex = 1;

function resize() {
  // LEARN: the canvas is drawn at a low resolution on purpose (see post.js).
  const h = PIXEL_HEIGHTS[pixelIndex];
  const w = Math.round(h * innerWidth / innerHeight);
  renderer.setSize(w, h, false);
  post.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- World -------------------------------------------------------------------
const terrain = createTerrain(seed);
const day = new DayCycle(0.27);
const chunks = new ChunkManager(scene, terrain, 6);
const sky = createSky();
const water = createWater();
const particles = createParticles();
scene.add(sky.mesh, water.mesh, particles.points);

// Lighting: one directional light (sun by day, moon by night) + sky/ground ambient.
const sun = new THREE.DirectionalLight('#ffffff', 2);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 500 });
sun.shadow.bias = -0.0008;
sun.shadow.normalBias = 0.4;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight('#ffffff', '#3a2f28', 1);
scene.add(hemi);
const moonColor = new THREE.Color('#8fa6ff');

const player = new Player(camera, terrain);
player.spawn();

// --- Input -------------------------------------------------------------------
const keys = new Set();
const ui = {
  title: document.getElementById('title'),
  hud: document.getElementById('hud'),
  info: document.getElementById('info'),
  compass: document.getElementById('compass'),
  toast: document.getElementById('toast'),
  paused: document.getElementById('paused'),
};
let hudHidden = false;
let started = false;

function refreshOverlays() {
  const locked = document.pointerLockElement === canvas;
  ui.title.classList.toggle('hidden', started);
  ui.hud.classList.toggle('hidden', hudHidden || player.cinematic || !started);
  ui.paused.style.display = started && !locked && !player.cinematic ? 'block' : 'none';
}

canvas.addEventListener('click', () => {
  if (!started) {
    started = true;
    player.cinematic = false;
    player.setMode('fly');
  }
  // Browsers refuse a re-lock right after Esc; ignore that, the next click works.
  Promise.resolve(canvas.requestPointerLock()).catch(() => {});
  refreshOverlays();
});
document.addEventListener('pointerlockchange', refreshOverlays);
document.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas && !player.cinematic) player.look(e.movementX, e.movementY);
});

addEventListener('keydown', (e) => {
  keys.add(e.code);
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) return;
  switch (e.code) {
    case 'KeyF':
      if (!player.cinematic) player.setMode(player.mode === 'fly' ? 'walk' : 'fly');
      break;
    case 'KeyC':
      if (!started) break;
      player.cinematic = !player.cinematic;
      if (!player.cinematic) player.setMode('fly');
      break;
    case 'KeyH': hudHidden = !hudHidden; break;
    case 'KeyN': location.search = '?seed=' + (Math.floor(Math.random() * 99999) + 1); break;
    case 'Digit1': case 'Digit2': case 'Digit3':
      pixelIndex = Number(e.code.slice(-1)) - 1;
      resize();
      break;
  }
  refreshOverlays();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

// --- Discovery: compass to the nearest landmark, toast when you reach it -----
const found = new Set();
let toastTimer = 0;
function toast(title, sub) {
  ui.toast.innerHTML = `${title}<small>${sub}</small>`;
  ui.toast.classList.add('show');
  toastTimer = 4;
}

const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
function compassText(lm) {
  const dx = lm.wx - player.pos.x, dz = lm.wz - player.pos.z;
  const bearing = Math.atan2(dx, -dz); // 0 = north (-z), clockwise
  const dir = DIRS[Math.round(((bearing + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 4)) % 8];
  // Where is it relative to where we're facing?
  let rel = Math.atan2(-dx, -dz) - player.yaw;
  rel = Math.atan2(Math.sin(rel), Math.cos(rel));
  const arrow = Math.abs(rel) < 0.35 ? '^ AHEAD ^' : rel > 0 ? '<< LEFT' : 'RIGHT >>';
  return `${LANDMARK_NAMES[lm.type]} ${Math.round(lm.distance)}M ${dir}<br>${arrow}`;
}

// --- Frame loop --------------------------------------------------------------
const clock = new THREE.Clock();
let time = 0;
let hudTimer = 0;
let frames = 0, fps = 0, fpsTimer = 0;

function frame() {
  const dt = Math.min(clock.getDelta(), 0.05);
  time += dt;

  day.update(dt * (keys.has('KeyT') ? 40 : 1));
  player.update(dt, keys);
  chunks.update(player.pos);

  // Fog and sky share the horizon color, so the world melts into the sky.
  scene.fog.color.copy(day.horizon);

  // Sun by day, moon by night. Fade each out near the horizon to avoid pops.
  const sunUp = day.sunDir.y;
  if (sunUp > 0) {
    sun.color.copy(day.sunColor);
    sun.intensity = day.sunIntensity * THREE.MathUtils.smoothstep(sunUp, 0, 0.1);
    sun.position.copy(day.sunDir);
  } else {
    sun.color.copy(moonColor);
    sun.intensity = 0.5 * THREE.MathUtils.smoothstep(-sunUp, 0, 0.1);
    sun.position.copy(day.sunDir).negate();
  }
  // The shadow camera follows the player (shadows only matter nearby).
  sun.position.multiplyScalar(200).add(player.pos);
  sun.target.position.copy(player.pos);
  hemi.color.copy(day.top).lerp(day.horizon, 0.4);
  hemi.intensity = day.ambient * 1.3;

  sky.update(camera, day, time);
  water.update(camera, day, scene.fog, time);
  particles.update(camera, day, time);

  post.render(renderer, scene, camera);

  // HUD (updated a few times per second; DOM updates are slow-ish)
  frames++;
  fpsTimer += dt;
  if (fpsTimer >= 1) { fps = Math.round(frames / fpsTimer); frames = 0; fpsTimer = 0; }
  hudTimer -= dt;
  if (hudTimer <= 0) {
    hudTimer = 0.2;
    const biome = terrain.biomeAt(player.pos.x, player.pos.z);
    ui.info.innerHTML =
      `${day.clock} <span>${biome}</span> ${player.mode === 'fly' ? 'FLYING' : 'WALKING'}<br>` +
      `SEED ${seed} &middot; ${Math.round(player.pos.x)}, ${Math.round(player.pos.z)} &middot; ${fps} FPS`;

    const lm = nearestLandmark(player.pos.x, player.pos.z, terrain, found);
    if (lm && lm.distance < 30 && started) {
      found.add(lm.wx + ',' + lm.wz);
      toast('DISCOVERED: ' + LANDMARK_NAMES[lm.type], `FOUND ${found.size}`);
    }
    ui.compass.innerHTML = lm ? compassText(lm) + `<br>FOUND ${found.size}` : '';
  }
  if (toastTimer > 0 && (toastTimer -= dt) <= 0) ui.toast.classList.remove('show');

  requestAnimationFrame(frame);
}

refreshOverlays();
frame();

// Handy for poking at things in the browser console.
window.pixelWorld = { player, day, chunks, terrain, renderer };
