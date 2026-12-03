// =============================================================================
// Day/night cycle. Time t goes 0 → 1 (0 = midnight, 0.25 = sunrise,
// 0.5 = noon, 0.75 = sunset). We define "keyframes" of colors and blend
// between the two around the current time. Everything — sky, fog, light,
// water — reads from this one source so the whole world stays in harmony.
// =============================================================================
import * as THREE from 'three';

// [time, skyTop, horizon (also fog), sunColor, sunIntensity, ambient, night]
const KEYS = [
  [0.00, '#060920', '#151b3d', '#000000', 0.0, 0.30, 1],
  [0.20, '#10143c', '#2e2c5e', '#000000', 0.0, 0.32, 1],
  [0.25, '#3d4f9c', '#e8915c', '#ff9a66', 1.0, 0.50, 0.3],
  [0.31, '#4a86d8', '#b8d6ec', '#fff0da', 2.2, 0.85, 0],
  [0.50, '#3b80df', '#cde4f4', '#ffffff', 2.6, 1.00, 0],
  [0.69, '#4a84d6', '#c4d8e8', '#ffeed8', 2.2, 0.85, 0],
  [0.75, '#3a4796', '#ff8550', '#ff8a4c', 1.0, 0.50, 0.3],
  [0.80, '#14164a', '#4c2f62', '#000000', 0.0, 0.32, 1],
  [1.00, '#060920', '#151b3d', '#000000', 0.0, 0.30, 1],
].map(([t, top, hor, sun, si, amb, night]) => ({
  t, top: new THREE.Color(top), horizon: new THREE.Color(hor), sun: new THREE.Color(sun), si, amb, night,
}));

const DAY_LENGTH = 360; // seconds for a full day

export class DayCycle {
  constructor(start = 0.27) {
    this.t = start;
    this.top = new THREE.Color();
    this.horizon = new THREE.Color();
    this.sunColor = new THREE.Color();
    this.sunIntensity = 0;
    this.ambient = 0;
    this.night = 0;
    this.sunDir = new THREE.Vector3();
    this.update(0);
  }

  update(dt) {
    this.t = (this.t + dt / DAY_LENGTH) % 1;

    let i = 0;
    while (KEYS[i + 1].t < this.t) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    let f = (this.t - a.t) / (b.t - a.t);
    f = f * f * (3 - 2 * f); // smooth the blend

    this.top.lerpColors(a.top, b.top, f);
    this.horizon.lerpColors(a.horizon, b.horizon, f);
    this.sunColor.lerpColors(a.sun, b.sun, f);
    this.sunIntensity = a.si + (b.si - a.si) * f;
    this.ambient = a.amb + (b.amb - a.amb) * f;
    this.night = a.night + (b.night - a.night) * f;

    // Sun travels a circle: rises in the east (+x), peaks overhead, sets west.
    const angle = (this.t - 0.25) * Math.PI * 2;
    this.sunDir.set(Math.cos(angle), Math.sin(angle), 0.35).normalize();
  }

  get clock() {
    const mins = Math.floor(this.t * 24 * 60);
    return String(Math.floor(mins / 60)).padStart(2, '0') + ':' + String(mins % 60).padStart(2, '0');
  }
}
