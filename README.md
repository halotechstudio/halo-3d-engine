# HALO 3D Engine

A small 3D engine that runs entirely in the browser. WebGL2, no dependencies, no build step.

It includes procedural noise, normal maps, roughness maps, ambient occlusion, HDRI sky, soft shadows, planar reflections, subsurface scattering and glass. A second file builds 3D models from plain-text recipes and has 28 ready materials.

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

## Build a model

Copy `halo3d-model.js` next to `halo3d.js`. A model is plain data: a list of solid shapes that can be cut, joined, hollowed and rounded.

```js
import { addModel, material } from './halo3d-model.js';

const table = addModel(engine, {
  name: 'Table',
  parts: [
    { material: 'walnut', cylinder: [0.5, 0.03], round: 0.006, at: [0, 0.735, 0] },
    { material: 'brass', tube: { points: [[0.12, 0.725, 0], [0.38, 0.012, 0]], radius: 0.012 }, ring: 3 },
  ],
}, { position: [0, 0, 1] });

table.rotation[1] = 0.5;                                              // move the whole model
engine.add(sphere(0.2), material(engine, 'gold'), { position: [1, 0.2, 1] }); // or use a material alone
```

[MODELS.md](MODELS.md) lists every shape, change and material. It is also written for AI assistants: give one that file and say what you want, and it can write the recipe.

`models.html` is a workbench: open an example, edit its recipe, build it, or copy the instructions for your AI with one button.

## API

| Call | Purpose |
|---|---|
| `new Engine(canvas, { pixelRatio, shadowMapSize })` | Start the engine. Throws a readable error if the device cannot run it. |
| `engine.add(geometry, material, { position, rotation, scale, parent, castShadow })` | Add a mesh and return it. Change its fields at any time. Rotation is in radians. `parent` is any object with a position, rotation and scale to follow. |
| `engine.remove(mesh)` | Remove a mesh, and free its geometry when nothing else uses it |
| `engine.bakeNoise({ type, size, scale, octaves, seed, warp, level, bump, ao, colors, roughness, metalness })` | Make a seamless material from noise. Types: `fbm`, `ridged`, `cells`, `wood`, `weave`, `brick`, `veins` |
| `await engine.loadTexture(url, { srgb, flipY })` | Load an image map |
| `engine.setSky({ sunDirection, clouds })` | HDR sky with a matching sun |
| `engine.setStudio()` | Grey photo studio with softboxes, for products |
| `await engine.loadHDRI(urlOrFile)` | Radiance `.hdr` sky; its sun casts the shadows |
| `engine.start((dt, elapsed) => {})`, `engine.stop()`, `engine.render()` | Run, stop, or draw one frame |
| `engine.dispose()` | Free the GPU |
| `plane`, `sphere`, `box`, `torusKnot`, `parametric` | Built-in shapes |
| `geometry({ positions, normals, uvs, indices })` | Your own triangles |
| `addModel(engine, recipe, { position, rotation, scale })` | Build a recipe. Returns the model, with `meshes`, `triangles` and `remove()` |
| `material(engine, name, changes)` | A ready material |
| `compileModel(recipe)` | Only the triangles, without a GPU. Works in Node or a worker |
| `orbit(engine, { minDistance, maxDistance, minHeight })` | Mouse, touch and keyboard camera |

**Material fields:** `color`, `roughness`, `metalness`, `emissive`, `albedoMap`, `normalMap`, `normalScale`, `roughnessMap`, `aoMap`, `aoStrength`, `metalnessMap`, `uvScale`, `reflective`, `subsurface: { color, radius }`, `transmission`, `thickness`, `tile` (metres per repeat, for meshes without UVs), `grain`

**Engine fields:** `camera { position, target, fov, near, far }`, `sun { direction, color }`, `exposure`, `environment`, `shadows { enabled, softness }`, `ao { enabled, radius, intensity }`, `reflections { enabled, scale }`

## Rules

[RULES.md](RULES.md) explains how to use each feature correctly. If you work with a coding agent, tell it to read that file first.

## Limits

- Needs WebGL2 with float render targets. Recent desktop and mobile browsers have both; some older phones do not.
- One shadow-casting light. No skinned animation, and no loader or export for model files. To use such a file, pass the arrays from your loader to `geometry()`.
- Glass shows solid objects behind it, but not other glass.
- Recipes suit products, furniture, buildings, props and simple characters. Realistic people and fine hair need a sculpting tool.
- Building a model takes about half a second to a few seconds and pauses the page while it runs.

## Test

`npm test` checks the file parser, colours, shapes and the model builder: closed meshes, right volumes, sharp edges and clear errors. It does not cover the shaders; use the demo switches for those.

## Licence

MIT. HALO 3D Engine is a HALO Studio product. HALO Studio is a brand of FGI Media LLP.
