# Pixel World — design (2026-12-03)

**Why:** a step up from Pixel Runner. Something impressive to show on X and a way to
learn real 3D / graphics programming. Feel: calm wonder, with freedom to fly.

**What:** an endless, pixelated 3D world to explore in the browser. Walk or glide;
terrain generates as you move and never repeats.

**Approaches considered:** (1) level up the 2D runner, (2) 2D falling-sand world,
(3) 2D survival arena, (4) 3D endless exploration — picked by the user.

**World**
- Biomes from height + moisture: ocean, beach, meadow, forest, drylands, highlands, snowy peaks.
- Animated water reflecting the sky.
- Day/night cycle: sunrise/sunset colors, stars, moon, fog color follows the sky.
- Trees and rocks scattered by biome; rare landmarks to discover (standing stones,
  ruins, glowing tree, obelisk), with a compass pointing to the nearest one.
- Floating dust by day, fireflies by night.

**Look:** low-res render target scaled up with crisp pixels, limited color levels
with ordered (Bayer) dithering. Cinematic mode (auto-glide, HUD hidden) for recording.

**How:** three.js + Vite. Noise-based terrain in 64-unit chunks loaded around the
player, built in Web Workers. Custom shaders for sky, water, particles and the
pixel post-process. Code is commented with `LEARN:` notes.

**Not included (for now):** goals/score, enemies, sound, saving, mobile controls.
