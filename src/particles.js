// =============================================================================
// Floating dust by day, blinking fireflies by night.
// LEARN: Doing the work on the GPU. 600 particles are created once; the vertex
// shader moves them and wraps them inside a box around the camera using mod(),
// so they look infinite and the CPU does nothing per particle.
// =============================================================================
import * as THREE from 'three';

const COUNT = 600;
const BOX = 70;

export function createParticles() {
  const positions = new Float32Array(COUNT * 3);
  const phases = new Float32Array(COUNT);
  for (let i = 0; i < COUNT; i++) {
    positions[i * 3] = Math.random() * BOX;
    positions[i * 3 + 1] = Math.random() * BOX;
    positions[i * 3 + 2] = Math.random() * BOX;
    phases[i] = Math.random();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uCam: { value: new THREE.Vector3() },
      uColor: { value: new THREE.Color() },
      uNight: { value: 0 },
      uOpacity: { value: 0.3 },
      uBox: { value: BOX },
    },
    vertexShader: /* glsl */ `
      uniform float uTime, uBox, uNight;
      uniform vec3 uCam;
      attribute float aPhase;
      varying float vAlpha;
      varying float vPhase;
      void main() {
        vec3 p = position + vec3(
          sin(uTime * 0.3 + aPhase * 6.28) * 2.0 + uTime * 0.6,
          sin(uTime * 0.5 + aPhase * 12.0) * 1.5,
          cos(uTime * 0.25 + aPhase * 9.0) * 2.0
        );
        // Wrap into a box centred on the camera
        p = mod(p - uCam + uBox * 0.5, uBox) - uBox * 0.5 + uCam;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        vAlpha = 1.0 - smoothstep(uBox * 0.2, uBox * 0.5, d);
        vPhase = aPhase;
        gl_PointSize = clamp(mix(14.0, 22.0, uNight) / d, 1.0, 3.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime, uNight, uOpacity;
      varying float vAlpha;
      varying float vPhase;
      void main() {
        float blink = mix(1.0, smoothstep(0.2, 1.0, sin(uTime * 1.7 + vPhase * 40.0)), uNight);
        gl_FragColor = vec4(uColor, vAlpha * blink * uOpacity);
      }
    `,
  });

  const points = new THREE.Points(geo, material);
  points.frustumCulled = false;

  const day = new THREE.Color('#ffffff');
  const night = new THREE.Color('#d6ff5c');

  return {
    points,
    update(camera, dayCycle, time) {
      const u = material.uniforms;
      u.uTime.value = time;
      u.uCam.value.copy(camera.position);
      u.uNight.value = dayCycle.night;
      u.uColor.value.lerpColors(day, night, dayCycle.night);
      u.uOpacity.value = 0.25 + dayCycle.night * 0.75;
    },
  };
}
