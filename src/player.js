// =============================================================================
// The player / camera. Three modes:
//   walk      — gravity, jumping, feet on the ground, gentle head-bob
//   fly       — free flight with momentum (feels like gliding)
//   cinematic — autopilot that glides over the landscape for recording clips
// LEARN: Frame-rate independent smoothing. `1 - Math.exp(-k * dt)` gives the
// same smoothing at 30, 60 or 144 FPS, unlike a fixed `lerp(a, b, 0.1)`.
// =============================================================================
import * as THREE from 'three';
import { WATER_LEVEL } from './world/terrain.js';

const EYE = 1.7;
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export class Player {
  constructor(camera, terrain) {
    this.camera = camera;
    this.terrain = terrain;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.yaw = 0;
    this.pitch = 0;
    this.roll = 0;
    this.mode = 'fly';
    this.cinematic = true;
    this.onGround = false;
    this.bob = 0;
    this.turnRate = 0;
    this.cineTime = Math.random() * 100;
    camera.rotation.order = 'YXZ';
  }

  // Find a nice starting spot: on land, not too high, near the origin.
  spawn() {
    const t = this.terrain;
    for (let r = 0; r < 4000; r += 16) {
      for (let a = 0; a < Math.PI * 2; a += 0.5) {
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        const h = t.groundHeight(x, z);
        if (h > 4 && h < 18) {
          this.pos.set(x, h + 30, z);
          this.yaw = a + Math.PI;
          this.pitch = -0.15;
          return;
        }
      }
    }
    this.pos.set(0, 40, 0);
  }

  look(dx, dy) {
    this.yaw -= dx * 0.0022;
    this.pitch = clamp(this.pitch - dy * 0.0022, -1.5, 1.5);
    this.turnRate += dx;
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'fly') this.vel.y = Math.max(this.vel.y, 6);
  }

  update(dt, keys) {
    if (this.cinematic) this.updateCinematic(dt);
    else if (this.mode === 'walk') this.updateWalk(dt, keys);
    else this.updateFly(dt, keys);

    const cam = this.camera;
    cam.position.copy(this.pos);
    if (this.mode === 'walk' && !this.cinematic) cam.position.y += Math.sin(this.bob) * 0.06;
    cam.rotation.set(this.pitch, this.yaw, this.roll);
    this.turnRate = 0;
  }

  forward(out) { return out.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)); }
  right(out) { return out.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); }

  updateWalk(dt, keys) {
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 16 : 7;

    const wish = this.forward(_a).multiplyScalar(f).add(this.right(_b).multiplyScalar(s));
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);
    const k = damp(this.onGround ? 10 : 2, dt);
    this.vel.x += (wish.x - this.vel.x) * k;
    this.vel.z += (wish.z - this.vel.z) * k;
    this.vel.y -= 24 * dt;

    if (this.onGround && keys.has('Space')) { this.vel.y = 8.5; this.onGround = false; }

    this.pos.addScaledVector(this.vel, dt);

    // Stand on the ground, or float at the water surface if it's deep.
    const ground = Math.max(this.terrain.groundHeight(this.pos.x, this.pos.z), WATER_LEVEL - 1.1);
    if (this.pos.y - EYE <= ground) {
      this.pos.y = ground + EYE;
      this.vel.y = 0;
      this.onGround = true;
    } else if (this.pos.y - EYE > ground + 0.3) {
      this.onGround = false;
    }

    const moving = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround) this.bob += moving * dt * 1.6;
    this.roll += (0 - this.roll) * damp(8, dt);
  }

  updateFly(dt, keys) {
    const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    const s = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const up = keys.has('Space') ? 1 : 0;
    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 75 : 24;

    // Fly where you look (pitch included), so looking down = diving.
    const look = _a.set(-Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), -Math.cos(this.yaw) * Math.cos(this.pitch));
    const wish = look.multiplyScalar(f).add(this.right(_b).multiplyScalar(s));
    wish.y += up;
    if (wish.lengthSq() > 0) wish.normalize().multiplyScalar(speed);

    this.vel.lerp(wish, damp(1.8, dt)); // low damping = momentum = gliding
    this.pos.addScaledVector(this.vel, dt);

    const floor = Math.max(this.terrain.groundHeight(this.pos.x, this.pos.z), WATER_LEVEL) + 2;
    if (this.pos.y < floor) { this.pos.y = floor; this.vel.y = Math.max(0, this.vel.y); }
    this.pos.y = Math.min(this.pos.y, 260);

    // Bank into turns like a glider.
    const targetRoll = clamp(-this.turnRate * 0.004 - s * 0.12, -0.45, 0.45);
    this.roll += (targetRoll - this.roll) * damp(4, dt);
  }

  updateCinematic(dt) {
    this.cineTime += dt;
    const t = this.cineTime;
    // A slow, wandering heading made of two sine waves.
    const turn = Math.sin(t * 0.07) * 0.1 + Math.sin(t * 0.023 + 1.3) * 0.07;
    this.yaw += turn * dt;

    const fwd = this.forward(_a);
    this.pos.addScaledVector(fwd, 13 * dt);

    // Look ahead so we rise *before* reaching a mountain, not into it.
    let highest = WATER_LEVEL;
    for (let d = 0; d <= 90; d += 15) {
      highest = Math.max(highest, this.terrain.groundHeight(this.pos.x + fwd.x * d, this.pos.z + fwd.z * d));
    }
    const target = highest + 16 + Math.sin(t * 0.11) * 6;
    this.pos.y += (target - this.pos.y) * damp(0.5, dt);
    this.pos.y = Math.max(this.pos.y, this.terrain.groundHeight(this.pos.x, this.pos.z) + 4);

    this.pitch += (-0.16 + Math.sin(t * 0.05) * 0.06 - this.pitch) * damp(1, dt);
    this.roll += (-turn * 1.6 - this.roll) * damp(1, dt);
    this.vel.copy(fwd).multiplyScalar(13);
  }
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
