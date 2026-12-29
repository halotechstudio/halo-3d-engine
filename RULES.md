# HALO 3D Engine: implementation rules

Follow these rules when you build a scene with the engine or change the engine itself. They are written for
people and for coding agents. **Must** marks a rule that breaks the picture when ignored.

## Rules for every scene

1. Colours given as `'#rrggbb'` are sRGB. Arrays such as `[1, 0.5, 0]` are already linear light.
2. Colour maps **must** be loaded with `srgb: true`. Every other map **must not** be.
3. Use real-world proportions, with one unit equal to one metre. Shadow width, occlusion radius and scattering radius are all distances.
4. Every mesh that uses a texture **must** have UVs, or a `tile` size in its material. Triangles **must** wind counter-clockwise seen from outside.
5. Share one geometry between meshes of the same shape. Each distinct geometry is uploaded once.
6. Bake noise and load skies during setup, never inside the frame callback.
7. Fix brightness with `engine.exposure`. Do not brighten materials to compensate for a dark sky.

## 1. Procedural noise

`engine.bakeNoise(options)` draws a height field on the GPU once, then derives colour, normal, roughness, occlusion and metalness maps from that same height.

- `scale` **must** be a whole number, or two of them for across and along. `weave` and the second number of `brick` **must** be even. The noise lattice wraps at that number, which is what makes the map tile without a seam.
- Choose the type by the structure you need: `fbm` for soil, plaster and stains; `ridged` for rock and veins; `cells` for cracked ground, paving and leather; `wood`, `weave`, `brick` and `veins` (marble) for what they are named after.
- Use `level` to flatten everything below a height. That gives puddles, worn metal and mortar.
- Two-value options (`colors`, `roughness`, `metalness`) run from the lowest point to the highest. Low `roughness` first gives wet hollows.
- Change `seed` before you change anything else when two surfaces look related.
- Start `bump` between 0.01 and 0.05. It is height as a fraction of the tile width, so larger values look like torn foil.
- Hide repetition by lowering `uvScale`, not by raising `octaves`.
- When changing the engine: keep height in 32-bit float. 16-bit height leaves visible terraces in the normals.

## 2. Normal maps

`normalMap`, `normalScale`

- Maps **must** use the OpenGL convention, with green pointing up. Flip the green channel of DirectX maps before loading.
- **Must** be loaded without `srgb`. A normal map read as colour tilts the whole surface.
- Use them for detail smaller than a silhouette. They do not change the outline, so model anything visible at the edge.
- Adjust `normalScale` between 0.5 and 1.5. Outside that range, make a new map.
- No tangent data is needed. The shader builds the frame from screen derivatives.
- When changing the engine: keep the sign test in `bumped()`. Mirrored passes reverse the derivatives, and without the test the bumps in reflections turn inside out.

## 3. Roughness map

`roughnessMap` (green channel), `roughness`

- The final value is `roughness × map`. Leave `roughness` at 1 when the map holds the real values.
- 0 is a mirror and 1 is chalk. Real surfaces sit between 0.15 and 0.95, and uniform values look like plastic.
- Vary roughness before adding more colour detail. It is what makes a surface read as worn, wet or touched.
- Keep `metalness` at 0 or 1. Use values between only at a border, such as the edge of rust.
- A glTF occlusion-roughness-metalness texture can go into all three slots: `aoMap`, `roughnessMap`, `metalnessMap`.

## 4. Ambient occlusion

`aoMap` (red channel) and `engine.ao = { enabled, radius, intensity }`

- The two work at different sizes. `aoMap` darkens pores and cracks inside one surface; the screen pass darkens contact between objects. Use both.
- Set `radius` to roughly the size of the gaps you want darkened, usually 0.2 to 1 metre. Too large gives grey halos.
- Keep `intensity` below 2. If occlusion is the first thing you notice, lower it.
- Never paint occlusion into the colour map. It would then darken surfaces in full sun.
- When changing the engine: occlusion **must** multiply sky light only, never the sun.

## 5. HDRI sky

`engine.setSky({ sunDirection, clouds })` or `await engine.loadHDRI(urlOrFile)`

- One sky **must** supply the background, the ambient light and the reflections. Do not add a separate ambient colour.
- Use Radiance `.hdr` panoramas twice as wide as they are high. 2048 × 1024 is enough for most scenes. EXR is not supported, and a JPEG panorama has no highlights to light with.
- Let the engine place the sun. `loadHDRI` finds the brightest point, moves its energy into `engine.sun`, and clips it from the sky so it is not counted twice.
- An overcast or indoor panorama gives a weak or black sun. That is correct. Set `engine.sun.color` yourself if you still want a shadow.
- If you override `engine.sun.direction`, keep it matched to the visible sun.
- Wrap `loadHDRI` in `try`/`catch`. Remote files need CORS headers.
- `engine.environment` scales the sky and its light together.

## 6. Soft shadows

`engine.shadows = { enabled, softness }`, and `castShadow` per mesh

- Large grounds **must not** cast shadows. The shadow map is fitted around the casters, so one huge caster blurs all the others. Reflective meshes are excluded by default; pass `castShadow: false` for other grounds.
- Shadows are sharp at contact and widen with distance. Set `softness` to the width of the light: 0.01 to 0.03 for clear noon, 0.05 to 0.1 for haze, up to 0.3 for a large softbox.
- Keep casters within a few tens of metres of each other. Raise `shadowMapSize` to 4096 before accepting blocky edges.
- There is one shadow-casting light, the sun.
- When changing the engine: do not hide acne by raising the bias, which detaches shadows from their objects. The slope term in `shadow()` already follows the receiver.

## 7. Planar reflection

`reflective: true`

- The mesh **must** be flat, and its surface **must** face local +Y, as `plane()` does. Rotate the mesh for a wall mirror. Curved objects reflect the sky without this flag.
- Each reflective mesh draws the whole scene again. Use one, or two at most.
- Lower `engine.reflections.scale` to 0.25 on phones. Rough floors hide the difference.
- Combine it with a roughness map. Reflections that break up across a surface look real; a perfect mirror looks like a demo.
- Mirrors do not appear inside other mirrors. They show sky there instead.
- Blur depends on roughness only, not on the distance to the reflected object.

## 8. Subsurface scattering

`subsurface: { color, radius }`

- `radius` is how far light travels inside the material, in metres. Match it to the object: about a third of the thickness of its thin parts. Too large makes it look like a lamp.
- `color` is the colour that travels furthest: red for skin, `[0.9, 0.35, 0.2]`; green for jade; warm white for wax.
- Use it on skin, wax, jade, leaves, milk and marble. Never use it with `metalness`.
- The mesh **must** be closed and **must** cast shadows, because thickness is read from the shadow map. With shadows off, only the soft wrap remains.
- Light it from behind or from the side. Lit from the front, the effect is hard to see.
- Keep the surface fairly smooth, with `roughness` from 0.2 to 0.5, so highlights sit on top of the glow.

## 9. Glass

- Set `transmission: 1`, a low `roughness`, and `thickness` in metres. More `thickness` bends the view more.
- Glass needs something to show: a dark room with bright lights (`setStudio()`) or a sky, and an object behind it.
- Tint it lightly. The colour deepens by itself at the rim.
- Glass does not cast a shadow unless you ask with `castShadow: true`.

## 10. Models and materials

- Follow [MODELS.md](MODELS.md) when you write a recipe.
- Metal has no colour of its own. It **must** have dark surroundings with bright lights to reflect, or it looks like grey plastic.
- Build models during setup. Building takes real time and pauses the page.

## Performance order

When frames are slow, change these in order and measure after each one:

1. `pixelRatio: 1` in the `Engine` options
2. `engine.reflections.scale = 0.25`, or fewer reflective meshes
3. `engine.ao.enabled = false`
4. `shadowMapSize: 1024`

## Rules for changing the engine

1. No dependencies and no build step. The engine stays one file and the model builder another, and a browser can import both directly.
2. Do lighting in linear HDR. Tone mapping and sRGB conversion happen once, in the output pass.
3. Run `npm test`, then switch each demo checkbox off and on. The picture must change, and then return exactly.
4. Check the browser console and `gl.getError()`. Both must be clean.
