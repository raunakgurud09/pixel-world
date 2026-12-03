# Pixel World

An endless, pixelated 3D world to explore in the browser — built with three.js.
Walk or glide over procedurally generated land with forests, mountains, lakes,
a full day/night cycle, fireflies, and rare landmarks to discover.

**[Explore it in your browser →](https://raunakgurud09.github.io/pixel-world/)**

```bash
npm install
npm run dev      # open the printed localhost URL
npm run build    # static site in dist/ — deploy anywhere (GitHub Pages, Vercel…)
```

## Controls
| Key | Action |
|---|---|
| Click | start / capture mouse |
| WASD + mouse | move & look |
| Space | jump (walk) / rise (fly) |
| Shift | fast |
| F | toggle fly / walk |
| C | cinematic autopilot (HUD hidden — for recording) |
| T (hold) | fast-forward time |
| 1 / 2 / 3 | pixel size (chunky → finer) |
| H | hide HUD |
| N | new world |

Worlds are seeded: the URL `?seed=4242` always produces the same world, so you can share one.

## How it works (search the code for `LEARN:`)
- `src/world/terrain.js` — fractal + ridged noise for terrain, biomes from height/moisture/slope
- `src/world/chunkWorker.js` — chunk meshes built in Web Workers (no stutter)
- `src/world/chunks.js` — infinite world: load near chunks, unload far ones
- `src/world/props.js` — instanced trees and rocks (thousands in a few draw calls)
- `src/world/landmarks.js` — deterministic landmarks + compass
- `src/sky.js`, `src/water.js`, `src/particles.js` — custom GLSL shaders
- `src/post.js` — low-res render target + Bayer dithering = the pixel look
- `src/daycycle.js` — color keyframes driving sky, fog, light and water
- `src/player.js` — walk/fly physics and the cinematic camera

## Recording for X
Press **C** for cinematic mode, **T** to roll time into a sunset, then record with
`Cmd+Shift+5` on macOS. Seeds with mountains next to water look best.
