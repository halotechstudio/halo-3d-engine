# HALO 3D Engine

A small 3D engine that runs entirely in the browser. One JavaScript file, WebGL2, no dependencies, no build step.

It includes procedural noise, normal maps, roughness maps, ambient occlusion, HDRI sky, soft shadows, planar reflections and subsurface scattering.

## Use it

Copy `halo3d.js` into your project and save this page beside it:

```html
<!doctype html>
<style>html, body, canvas { margin: 0; width: 100%; height: 100%; display: block }</style>
<canvas id="view"></canvas>
<script type="module">
  import { Engine, orbit, plane, sphere, torusKnot } from './halo3d.js';

  const engine = new Engine(document.getElementById('view'));
  orbit(engine);

  // Procedural noise makes the colour, normal, roughness and occlusion maps together.
  const ground = engine.bakeNoise({ scale: 5, level: 0.36, bump: 0.012, colors: ['#1d1c1b', '#857c70'], roughness: [0.03, 0.95] });
  engine.add(plane(60), { ...ground, uvScale: 12, reflective: true });

  // Wax: light passes through the thin parts.
  const wax = engine.add(torusKnot(0.8, 0.2), { color: '#f0d9b5', roughness: 0.3, subsurface: { color: [0.9, 0.5, 0.25], radius: 0.2 } }, { position: [0, 1.3, 0] });
  engine.add(sphere(0.5), { color: '#d9d4cc', metalness: 1, roughness: 0.15 }, { position: [1.8, 0.5, 0] });

  engine.setSky({ sunDirection: [0.5, 0.5, -0.6], clouds: 0.4 });
  engine.start((dt) => { wax.rotation[1] += dt * 0.3; });
</script>
```

Browsers do not load modules from `file://`, so serve the folder: `npx http-server`, or any static host.

The full demo is `index.html`. It has a switch for each feature and accepts your own `.hdr` sky.

## API

| Call | Purpose |
|---|---|
| `new Engine(canvas, { pixelRatio, shadowMapSize })` | Start the engine. Throws a readable error if the device cannot run it. |
| `engine.add(geometry, material, { position, rotation, scale, castShadow })` | Add a mesh and return it. Change its fields at any time. Rotation is in radians. |
| `engine.remove(mesh)` | Remove a mesh |
| `engine.bakeNoise({ type, size, scale, octaves, seed, warp, level, bump, ao, colors, roughness, metalness })` | Make a seamless material from noise |
| `await engine.loadTexture(url, { srgb, flipY })` | Load an image map |
| `engine.setSky({ sunDirection, clouds })` | HDR sky with a matching sun |
| `await engine.loadHDRI(urlOrFile)` | Radiance `.hdr` sky; its sun casts the shadows |
| `engine.start((dt, elapsed) => {})`, `engine.stop()`, `engine.render()` | Run, stop, or draw one frame |
| `engine.dispose()` | Free the GPU |
| `plane`, `sphere`, `box`, `torusKnot`, `parametric` | Built-in shapes |
| `geometry({ positions, normals, uvs, indices })` | Your own triangles |
| `orbit(engine, { minDistance, maxDistance, minHeight })` | Mouse, touch and keyboard camera |

**Material fields:** `color`, `roughness`, `metalness`, `emissive`, `albedoMap`, `normalMap`, `normalScale`, `roughnessMap`, `aoMap`, `aoStrength`, `metalnessMap`, `uvScale`, `reflective`, `subsurface: { color, radius }`

**Engine fields:** `camera { position, target, fov, near, far }`, `sun { direction, color }`, `exposure`, `environment`, `shadows { enabled, softness }`, `ao { enabled, radius, intensity }`, `reflections { enabled, scale }`

## Rules

[RULES.md](RULES.md) explains how to use each feature correctly. If you work with a coding agent, tell it to read that file first.

## Limits

- Needs WebGL2 with float render targets. Recent desktop and mobile browsers have both; some older phones do not.
- One shadow-casting light. No transparency, skinned animation or model-file loader. For models, pass the arrays from your loader to `geometry()`.

## Test

`npm test` checks the file parser, colours and shapes. It does not cover the shaders; use the demo switches for those.

## Licence

MIT. HALO 3D Engine is a HALO Studio product. HALO Studio is a brand of FGI Media LLP.
