# How to write a HALO 3D model

A model is one JSON recipe: a list of solid parts, each with a material. The engine turns it into a closed mesh with real edges, so any part can be cut, joined, hollowed or rounded.

Units are metres and degrees. Y is up. The model faces +Z and stands on y = 0. Every shape is centred on its own origin unless noted.

```json
{
  "name": "Mug",
  "materials": { "clay": { "use": "ceramic", "color": "#3f6f8f" } },
  "parts": [
    {
      "name": "cup", "material": "clay",
      "lathe": { "points": [[0, 0], [0.04, 0], [0.042, 0.095], [0.038, 0.095], [0.036, 0.006], [0, 0.006]] },
      "round": 0.002,
      "add": [{ "tube": { "points": [[0.039, 0.075, 0], [0.068, 0.07, 0], [0.066, 0.03, 0], [0.038, 0.022, 0]], "radius": 0.005, "smooth": true } }],
      "blend": 0.006
    }
  ]
}
```

## Shapes

Each part, and each shape inside a list, has exactly one of these.

| Shape | Value |
|---|---|
| `box` | `[width, height, depth]` |
| `sphere` | radius |
| `cylinder` | `[radius, height]`, along Y |
| `cone` | `[bottom radius, top radius, height]`, along Y |
| `torus` | `[ring radius, thickness radius]`, lying flat |
| `extrude` | `{ "points": [[x, y], …], "depth": d, "smooth": false }`. A closed outline, pushed out along Z |
| `lathe` | `{ "points": [[radius, y], …], "smooth": false }`. Half an outline, spun around Y. Not centred |
| `tube` | `{ "points": [[x, y, z], …], "radius": r, "smooth": false, "closed": false }`. `radius` may be a list, one per point |
| `group` | a list of shapes joined into one |

`smooth` draws a curve through the points instead of straight lines.

## Changes

Parts and the shapes inside `group`, `add`, `cut` and `keep` all take these, so a cylinder inside a group can have its own `round`, `turn` and `at`. They always happen in this order, whatever order you write them in.

| Key | Value | Effect |
|---|---|---|
| `round` | metres | Rounds the edges of box, cylinder, cone, extrude and lathe. The size stays the same. Does not reach into a `group`: round the shapes inside it |
| `shell` | metres | Hollows the shape, leaving a wall this thick |
| `add`, `cut`, `keep` | list of shapes | Joins, removes, or keeps only the overlap. The shapes use the part's own space |
| `blend` | metres | Melts `add`, `cut`, `keep` and `group` joints together instead of leaving a crease |
| `twist` | degrees per metre | Twists around Y |
| `scale` | number or `[x, y, z]` | |
| `turn` | `[x, y, z]` degrees | Turns around Z first, then Y, then X. `[90, 0, 0]` lays a cylinder along Z, `[0, 0, 90]` lays it along X |
| `at` | `[x, y, z]` | Moves |
| `mirror` | `"x"`, `"y"` or `"z"` | Adds a mirrored copy on the other side of 0 |
| `ring` | whole number | That many copies in a circle around Y. `at` happens first, so use it to set the radius of the circle |
| `repeat` | `{ "count": [x, y, z], "step": [x, y, z] }` | A centred grid of copies |

Parts can also have `name`, `material`, `grain` (`"x"`, `"y"` or `"z"`, the direction of wood grain or brushing, `"y"` if left out) and `detail` (triangle size in metres, chosen for you if left out).

## Materials

`material` is a name from `materials` in the recipe, a ready material, or an object. Ready materials:

- Wood: `oak`, `walnut`, `pine`
- Metal: `steel`, `brushedSteel`, `gold`, `brass`, `copper`, `blackMetal`, `agedCopper`, `rustedIron`
- Stone and building: `marble`, `granite`, `concrete`, `brick`, `terracotta`
- Cloth and leather: `cotton`, `denim`, `leather`
- Other: `plastic`, `gloss` (shiny paint), `rubber`, `ceramic`, `glass`, `frostedGlass`, `skin`, `wax`, `jade`

Change one with an object: `{ "use": "leather", "colors": ["#101010", "#2c2c2c"] }`.

| Key | Meaning |
|---|---|
| `use` | The ready material to start from |
| `color` | `"#rrggbb"`. Works on every material. On a patterned one it multiplies the pattern's own colours |
| `colors` | Two colours, for the low and high parts of the pattern. Patterned materials only |
| `roughness`, `metalness` | 0 to 1. On patterned materials they multiply the pattern |
| `tile` | Metres before the pattern repeats |
| `emissive` | Glow, as `"#rrggbb"` or `[r, g, b]`. Numbers above 1 are brighter than white |
| `transmission`, `thickness` | Glass: 1 is clear. `thickness` in metres sets how far it bends what is behind it |
| `subsurface` | `{ "color": [r, g, b], "radius": metres }`. Light soaking through |

## Rules

1. Use real sizes. A chair seat is 0.45 high, a mug 0.095, a door 2.1. Rounding, texture scale and shadows all depend on it.
2. Start with the largest masses and check the proportions before adding detail.
3. Make one part per material. Shapes that share a material and touch belong in one part.
4. Round every made edge: 1 to 3 mm on furniture, less on small products. Perfectly sharp edges catch no light and look fake.
5. Overlap parts that touch by a millimetre or more. Exactly touching faces flicker.
6. Make a cutting shape longer than what it cuts, so it comes out at both ends.
7. Use `lathe` for anything turned (bottle, bowl, lamp, wheel), `extrude` for flat outlines, `tube` for legs, handles and wires, and `group` with `blend` for bodies, animals and plants.
8. Use `mirror`, `ring` and `repeat` instead of writing copies. Copies from `ring` and `repeat` on a part share one mesh, so they are nearly free.
9. A wheel's axle points sideways. On a vehicle that faces +Z, wheels are cylinders with `turn` `[0, 0, 90]`, repeated along X and Z.
10. Point `grain` along the length of each wooden piece.
11. Leave `detail` out first. If a small feature looks soft, set `detail` on that part to a third of the feature's size. Halving it makes about four times the triangles.
12. Glass shows solid things behind it, but not other glass.

A recipe with a mistake is refused, with the place and the reason. A recipe is plain data, never run as code.
