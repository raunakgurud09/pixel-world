// =============================================================================
// LEARN: Post-processing — the "pixel look".
// 1. The scene is rendered into an off-screen texture (a render target) at a
//    tiny resolution, e.g. 384x216.
// 2. A full-screen shader reads that texture and reduces each color channel to
//    a few levels, using a 4x4 Bayer matrix to "dither" — the checkerboard
//    pattern old consoles used to fake in-between colors.
// 3. The canvas itself is tiny and CSS scales it up with `image-rendering:
//    pixelated`, so every game pixel becomes a crisp square on screen.
// =============================================================================
import * as THREE from 'three';

export function createPost() {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,       // keep precision before we quantize
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
  });

  const material = new THREE.ShaderMaterial({
    uniforms: {
      tScene: { value: target.texture },
      uRes: { value: new THREE.Vector2(1, 1) },
      uLevels: { value: 14 },
      uDither: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D tScene;
      uniform vec2 uRes;
      uniform float uLevels, uDither;
      varying vec2 vUv;

      // Ordered dither thresholds, built recursively from a 2x2 pattern.
      float bayer2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
      float bayer4(vec2 a) { return bayer2(0.5 * a) * 0.25 + bayer2(a); }

      vec3 toSRGB(vec3 c) {
        return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
      }

      void main() {
        vec3 c = toSRGB(clamp(texture2D(tScene, vUv).rgb, 0.0, 1.0));
        float threshold = (bayer4(gl_FragCoord.xy) - 0.5) * uDither;
        c = floor(c * uLevels + 0.5 + threshold) / uLevels;

        // gentle vignette
        vec2 q = vUv - 0.5;
        c *= 1.0 - dot(q, q) * 0.45;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }
    `,
    depthTest: false,
    depthWrite: false,
  });

  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  return {
    target,
    material,
    setSize(w, h) {
      target.setSize(w, h);
      material.uniforms.uRes.value.set(w, h);
    },
    render(renderer, worldScene, worldCamera) {
      renderer.setRenderTarget(target);
      renderer.render(worldScene, worldCamera);
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}
