// =============================================================================
// LEARN: A sky shader. Instead of a texture, the sky is a big sphere around the
// camera, and a fragment shader computes the color for every pixel from the
// view direction: a gradient from horizon to zenith, a glow + disc for the sun,
// a moon on the opposite side, and stars from a hash of the direction.
// =============================================================================
import * as THREE from 'three';

export function createSky() {
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color() },
      uHorizon: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uSunColor: { value: new THREE.Color() },
      uNight: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop, uHorizon, uSunDir, uSunColor;
      uniform float uNight, uTime;
      varying vec3 vDir;

      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      void main() {
        vec3 d = normalize(vDir);
        float e = d.y; // elevation: -1 (down) .. 1 (up)

        vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, e));
        col = mix(col, uHorizon * 0.75, smoothstep(0.0, -0.3, e));

        // Sun: soft glow + hard disc
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 10.0) * 0.25 + pow(sd, 120.0) * 0.6);
        float disc = smoothstep(0.9975, 0.998, sd) * step(-0.02, e);
        col = mix(col, uSunColor * 1.4 + 0.25, disc * step(0.01, uSunColor.r));

        // Moon, opposite the sun
        float md = max(dot(d, -uSunDir), 0.0);
        col = mix(col, vec3(0.86, 0.88, 1.0), smoothstep(0.9984, 0.999, md) * uNight);
        col += vec3(0.25, 0.3, 0.5) * pow(md, 40.0) * 0.3 * uNight;

        // Stars: chop the sky into tiny cells, light up a few at random
        vec3 cell = floor(d * 240.0);
        float star = step(0.9965, hash(cell));
        float twinkle = 0.55 + 0.45 * sin(uTime * 2.5 + hash(cell + 3.1) * 60.0);
        col += vec3(star * twinkle * uNight * smoothstep(0.02, 0.2, e));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), material);
  mesh.renderOrder = -1;   // draw first, behind everything
  mesh.frustumCulled = false;

  return {
    mesh,
    update(camera, day, time) {
      mesh.position.copy(camera.position); // the sky follows you, so it's infinitely far
      const u = material.uniforms;
      u.uTop.value.copy(day.top);
      u.uHorizon.value.copy(day.horizon);
      u.uSunDir.value.copy(day.sunDir);
      u.uSunColor.value.copy(day.sunColor);
      u.uNight.value = day.night;
      u.uTime.value = time;
    },
  };
}
