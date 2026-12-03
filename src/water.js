// =============================================================================
// LEARN: Water without real reflections. A flat plane at sea level, with a
// shader that:
//   - fakes ripples by bending the surface normal with a few moving sine waves,
//   - uses the Fresnel effect (water reflects more at grazing angles) to blend
//     between deep water color and sky color,
//   - adds a sharp sun glint (specular highlight),
//   - is slightly transparent so the sand shows through in the shallows.
// =============================================================================
import * as THREE from 'three';
import { WATER_LEVEL } from './world/terrain.js';

export function createWater() {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uWater: { value: new THREE.Color('#2a6fa8') },
      uDeep: { value: new THREE.Color() },
      uSky: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3() },
      uSunColor: { value: new THREE.Color() },
      uSun: { value: 1 },
      uFogColor: { value: new THREE.Color() },
      uFogNear: { value: 0 },
      uFogFar: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uSun, uFogNear, uFogFar;
      uniform vec3 uDeep, uSky, uSunDir, uSunColor, uFogColor;
      varying vec3 vWorld;

      void main() {
        vec2 p = vWorld.xz;
        float t = uTime;
        // Slope of a sum of waves → a wobbly normal
        float dx = cos(p.x * 0.21 + t * 1.1) * 0.05 + cos((p.x + p.y) * 0.37 + t * 1.7) * 0.04 + cos(p.x * 0.9 - t * 2.3) * 0.02;
        float dz = cos(p.y * 0.18 - t * 0.9) * 0.05 + cos((p.y - p.x) * 0.33 + t * 1.3) * 0.04 + cos(p.y * 1.1 + t * 2.0) * 0.02;
        vec3 N = normalize(vec3(-dx, 1.0, -dz));

        vec3 toCam = cameraPosition - vWorld;
        float dist = length(toCam);
        vec3 V = toCam / dist;

        float fresnel = pow(1.0 - max(dot(V, N), 0.0), 4.0);
        vec3 col = mix(uDeep, uSky, clamp(fresnel * 0.9 + 0.08, 0.0, 1.0));

        vec3 R = reflect(-V, N);
        float spec = pow(max(dot(R, uSunDir), 0.0), 90.0) * uSun;
        col += uSunColor * spec * 2.0;

        float alpha = mix(0.72, 0.95, fresnel);
        float fog = smoothstep(uFogNear, uFogFar, dist);
        col = mix(col, uFogColor, fog);
        gl_FragColor = vec4(col, mix(alpha, 1.0, fog));
      }
    `,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), material);
  mesh.position.y = WATER_LEVEL;
  mesh.frustumCulled = false;

  return {
    mesh,
    update(camera, day, fog, time) {
      // The plane follows the camera, so the sea is endless too.
      mesh.position.x = camera.position.x;
      mesh.position.z = camera.position.z;
      const u = material.uniforms;
      u.uTime.value = time;
      u.uDeep.value.copy(u.uWater.value).multiplyScalar(0.25 + day.ambient * 0.75);
      u.uSky.value.copy(day.horizon).lerp(day.top, 0.3);
      u.uSunDir.value.copy(day.sunDir);
      u.uSunColor.value.copy(day.sunColor);
      u.uSun.value = day.sunIntensity > 0 ? 1 : 0;
      u.uFogColor.value.copy(fog.color);
      u.uFogNear.value = fog.near;
      u.uFogFar.value = fog.far;
    },
  };
}
