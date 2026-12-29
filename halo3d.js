// HALO 3D Engine: a dependency-free WebGL2 renderer in one file. MIT licence.
// How each feature must be used is in RULES.md.

// ───────────────────────────── maths (column-major 4x4) ─────────────────────────────

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const normalize = (a) => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

/** Matrix product a × b. */
export function mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++)
    for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}

function lookAt(eye, target) {
  const z = normalize(sub(eye, target));
  const x = normalize(cross(Math.abs(z[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0], z));
  const y = cross(z, x);
  return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -dot(x, eye), -dot(y, eye), -dot(z, eye), 1]);
}

function perspective(tan, aspect, n, f) {
  return new Float32Array([1 / (tan * aspect), 0, 0, 0, 0, 1 / tan, 0, 0, 0, 0, (n + f) / (n - f), -1, 0, 0, 2 * n * f / (n - f), 0]);
}

/** Matrix for a position, XYZ rotation in radians, and scale. */
export function modelMatrix({ position: p, rotation: r, scale }) {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  const [a, b, c] = r.map(Math.cos), [d, e, f] = r.map(Math.sin);
  return new Float32Array([
    b * c * s[0], (a * f + d * e * c) * s[0], (d * f - a * e * c) * s[0], 0,
    -b * f * s[1], (a * c - d * e * f) * s[1], (d * c + a * e * f) * s[1], 0,
    e * s[2], -d * b * s[2], a * b * s[2], 0,
    p[0], p[1], p[2], 1]);
}

/** '#rrggbb' (sRGB) becomes linear RGB. Arrays are taken as already linear. */
export function color(c) {
  if (typeof c !== 'string') return c;
  if (!/^#[0-9a-f]{6}$/i.test(c)) throw new Error(`HALO 3D Engine: colour must be '#rrggbb' or [r, g, b], got '${c}'`);
  return [1, 3, 5].map((i) => {
    const v = parseInt(c.slice(i, i + 2), 16) / 255;
    return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
}

// ───────────────────────────── geometry ─────────────────────────────

/** Wrap your own triangle data. Winding is counter-clockwise seen from outside. */
export function geometry({ positions, normals, uvs, indices }) {
  if (!positions?.length || normals?.length !== positions.length) throw new Error('HALO 3D Engine: geometry needs positions and one normal per vertex');
  const count = positions.length / 3;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  positions.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const center = lo.map((v, i) => (v + hi[i]) / 2);
  let radius = 0;
  for (let i = 0; i < positions.length; i += 3) radius = Math.max(radius, Math.hypot(positions[i] - center[0], positions[i + 1] - center[1], positions[i + 2] - center[2]));
  return {
    positions: new Float32Array(positions),
    normals: new Float32Array(normals),
    uvs: new Float32Array(uvs ?? count * 2),
    indices: new Uint32Array(indices ?? Array.from({ length: count }, (_, i) => i)),
    center,
    radius,
  };
}

/** Surface from fn(u, v) => [x, y, z, nx, ny, nz], where u runs right and v runs up seen from outside. */
export function parametric(fn, nu, nv) {
  const positions = [], normals = [], uvs = [], indices = [];
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const p = fn(i / nu, j / nv);
    positions.push(p[0], p[1], p[2]); normals.push(p[3], p[4], p[5]); uvs.push(i / nu, j / nv);
    if (i < nu && j < nv) {
      const a = j * (nu + 1) + i, d = a + nu + 1;
      indices.push(a, a + 1, d + 1, a, d + 1, d);
    }
  }
  return geometry({ positions, normals, uvs, indices });
}

export const plane = (width = 1, depth = width) => parametric((u, v) => [(u - 0.5) * width, 0, (0.5 - v) * depth, 0, 1, 0], 1, 1);

export const sphere = (radius = 1, segments = 64) => parametric((u, v) => {
  const a = u * 2 * Math.PI, b = (v - 0.5) * Math.PI;
  const n = [Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)];
  return [n[0] * radius, n[1] * radius, n[2] * radius, ...n];
}, segments, segments / 2);

export function box(w = 1, h = w, d = w) {
  const positions = [], normals = [], uvs = [], indices = [];
  const faces = [[[1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 0, 1]], [[0, 1, 0], [1, 0, 0]], [[0, -1, 0], [1, 0, 0]], [[0, 0, 1], [1, 0, 0]], [[0, 0, -1], [-1, 0, 0]]];
  for (const [n, r] of faces) {
    const up = cross(n, r), base = positions.length / 3;
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      positions.push(...[w, h, d].map((size, i) => (n[i] + r[i] * s + up[i] * t) * size / 2));
      normals.push(...n); uvs.push((s + 1) / 2, (t + 1) / 2);
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  return geometry({ positions, normals, uvs, indices });
}

export function torusKnot(radius = 1, tube = 0.3, p = 2, q = 3, segments = 256) {
  const at = (t) => {
    const a = t * 2 * Math.PI * p, r = radius * (2 + Math.cos(a * q / p)) / 3;
    return [r * Math.cos(a), r * Math.sin(a), radius * Math.sin(a * q / p) / 2];
  };
  return parametric((u, v) => {
    const c = at(u), t = normalize(sub(at(u + 1e-4), at(u - 1e-4)));
    const b = normalize(cross(t, c)), n = cross(b, t), a = -v * 2 * Math.PI;
    const o = n.map((x, i) => x * Math.cos(a) + b[i] * Math.sin(a));
    return [c[0] + o[0] * tube, c[1] + o[1] * tube, c[2] + o[2] * tube, ...o];
  }, segments, 32);
}

// ───────────────────────────── Radiance .hdr files ─────────────────────────────

/** Decode a Radiance RGBE (.hdr) file into linear RGBA floats, top row first. */
export function parseHDR(buffer) {
  const b = new Uint8Array(buffer);
  const bad = (why) => new Error(`HALO 3D Engine: not a usable .hdr file (${why})`);
  let at = 0;
  const line = () => {
    const start = at;
    while (at < b.length && b[at] !== 10) at++;
    return String.fromCharCode(...b.subarray(start, Math.min(at++, start + 512)));
  };
  if (!line().startsWith('#?')) throw bad('missing #? header');
  for (let l = line(); l.trim() !== ''; l = line()) {
    if (at >= b.length) throw bad('header never ends');
    if (l.startsWith('FORMAT=') && !l.includes('32-bit_rle_rgbe')) throw bad(l);
  }
  const m = /^-Y (\d+) \+X (\d+)\s*$/.exec(line());
  if (!m) throw bad('unsupported orientation');
  const height = +m[1], width = +m[2];
  if (!width || !height || width * height > 16384 * 8192) throw bad(`size ${width}x${height}`);

  const data = new Float32Array(width * height * 4), row = new Uint8Array(width * 4);
  for (let y = 0; y < height; y++) {
    if (b[at] === 2 && b[at + 1] === 2 && (b[at + 2] << 8 | b[at + 3]) === width) {
      at += 4;
      for (let ch = 0; ch < 4; ch++) for (let x = 0; x < width;) {
        let n = b[at++];
        const run = n > 128;
        if (run) n -= 128;
        if (!n || x + n > width) throw bad('corrupt or truncated data');
        for (let i = 0; i < n; i++) row[x++ * 4 + ch] = run ? b[at] : b[at++];
        if (run) at++;
      }
    } else {
      // shortcut: flat scanlines only, not the pre-1991 run-length form; add it if such a file ever turns up.
      row.set(b.subarray(at, at + width * 4));
      at += width * 4;
    }
    if (at > b.length) throw bad('truncated data');
    for (let x = 0; x < width; x++) {
      const e = row[x * 4 + 3], f = e ? 2 ** (e - 136) : 0, o = (y * width + x) * 4;
      data[o] = row[x * 4] * f; data[o + 1] = row[x * 4 + 1] * f; data[o + 2] = row[x * 4 + 2] * f; data[o + 3] = 1;
    }
  }
  return { width, height, data };
}

/**
 * Move everything brighter than `limit` out of the sky and into one directional light, so the sun
 * can cast shadows without being counted twice. Edits `data` in place.
 */
export function extractSun({ width, height, data }, limit = 20) {
  const sun = [0, 0, 0];
  let best = 0, direction = [0, 1, 0];
  for (let y = 0; y < height; y++) {
    const theta = (y + 0.5) / height * Math.PI;
    const solid = (2 * Math.PI / width) * (Math.PI / height) * Math.sin(theta);
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4, peak = Math.max(data[o], data[o + 1], data[o + 2]);
      if (peak > best) {
        best = peak;
        const phi = ((x + 0.5) / width - 0.5) * 2 * Math.PI;
        direction = [Math.cos(phi) * Math.sin(theta), Math.cos(theta), Math.sin(phi) * Math.sin(theta)];
      }
      if (peak > limit) for (let c = 0; c < 3; c++) {
        const kept = data[o + c] * limit / peak;
        sun[c] += (data[o + c] - kept) * solid;
        data[o + c] = kept;
      }
    }
  }
  return { direction, color: sun };
}

// ───────────────────────────── shaders ─────────────────────────────

const HEAD = `#version 300 es
precision highp float; precision highp int;
precision highp sampler2D; precision highp samplerCube; precision highp sampler2DShadow;
const float PI = 3.14159265359;
// Interleaved gradient noise: neighbouring pixels get different values, so blurs hide the pattern.
float dither(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
// Evenly spread points on a disc.
vec2 disc(int i, int n, float turn) {
  float a = float(i) * 2.39996323 + turn * 2. * PI;
  return sqrt((float(i) + .5) / float(n)) * vec2(cos(a), sin(a));
}
`;

const NOISE = `
uint pcg(uint v) { uint s = v * 747796405u + 2891336453u, w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
// The lattice wraps at 'per', which is what makes every map tile without a seam.
uint cellHash(ivec2 p, ivec2 per, int seed) { p = ((p % per) + per) % per; return pcg(uint(p.x) + pcg(uint(p.y) + pcg(uint(seed)))); }
float corner(ivec2 i, vec2 f, ivec2 per, int seed) { float a = float(cellHash(i, per, seed)) * (2. * PI / 4294967296.); return dot(vec2(cos(a), sin(a)), f); }
float gnoise(vec2 p, ivec2 per, int seed) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6. - 15.) + 10.);
  return 1.4 * mix(mix(corner(i, f, per, seed), corner(i + ivec2(1, 0), f - vec2(1, 0), per, seed), u.x),
                   mix(corner(i + ivec2(0, 1), f - vec2(0, 1), per, seed), corner(i + ivec2(1, 1), f - vec2(1, 1), per, seed), u.x), u.y);
}
float fbm(vec2 p, ivec2 per, int octaves, int seed, bool ridged) {
  float sum = 0., amp = 1., total = 0.;
  for (int o = 0; o < octaves; o++) {
    float n = gnoise(p, per, seed + o);
    sum += amp * (ridged ? 1. - 2. * abs(n) : n); total += amp;
    p *= 2.; per *= 2; amp *= .5;
  }
  return sum / total;
}
// Distance to the border between cells: 0 in the cracks, larger inside each plate.
float cells(vec2 p, ivec2 per, int seed) {
  ivec2 i = ivec2(floor(p)); vec2 f = fract(p); float a = 9., b = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    uint h = cellHash(i + ivec2(x, y), per, seed);
    float d = length(vec2(x, y) + vec2(h & 65535u, h >> 16u) / 65535. - f);
    if (d < a) { b = a; a = d; } else b = min(b, d);
  }
  return b - a;
}
`;

const SCREEN_VS = `#version 300 es
out vec2 vUv;
void main() { vUv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.; gl_Position = vec4(vUv * 2. - 1., 1., 1.); }`;

const HEIGHT_FS = HEAD + NOISE + `
in vec2 vUv; out vec4 o;
uniform ivec2 uScale; uniform int uType, uOctaves, uSeed; uniform float uWarp, uLevel;
void main() {
  vec2 p = vUv * vec2(uScale);
  p += uWarp * vec2(gnoise(p, uScale, uSeed + 50), gnoise(p, uScale, uSeed + 60));
  float h = smoothstep(.25, .75, fbm(p, uScale, uOctaves, uSeed, uType == 1) * .5 + .5);
  if (uType == 2) h = h * .35 + .65 * smoothstep(.0, .18, cells(p, uScale, uSeed + 70));
  if (uType == 6) {
    // Veins: thin lines where the noise crosses zero, broken up by a second layer, over faint clouding.
    float line = 1. - smoothstep(0., .045, abs(fbm(p, uScale, uOctaves, uSeed + 100, false))), fine = 1. - smoothstep(0., .02, abs(fbm(p * 2., uScale * 2, uOctaves, uSeed + 110, false)));
    h = clamp(line * smoothstep(-.15, .3, fbm(p, uScale, 3, uSeed + 120, false)) + .35 * fine * h + .12 * h, 0., 1.);
  }
  if (uType == 3) {
    // Wood: growth rings across, stretched fibres along V.
    float ring = fract(p.x + 1.6 * fbm(p, uScale, 3, uSeed + 80, false)), fibre = fbm(p * vec2(16, 2), uScale * ivec2(16, 2), 4, uSeed + 90, false) + .5;
    h = .65 * smoothstep(0., .8, ring) * (1. - smoothstep(.9, 1., ring)) + .35 * fibre;
  }
  if (uType == 4) {
    // Weave: threads pass over and under each other.
    vec2 c = fract(p) - .5; ivec2 i = ivec2(floor(p)); if (((i.x + i.y) & 1) == 1) c = c.yx;
    h = clamp(sqrt(max(0., 1. - 4. * c.x * c.x)) * (.45 + .55 * cos(c.y * PI)) * (.85 + .3 * h), 0., 1.);
  }
  if (uType == 5) {
    // Brick: every second row moves half a brick.
    vec2 b = p + vec2(.5 * mod(floor(p.y), 2.), 0.), f = fract(b), edge = min(f, 1. - f) / vec2(uScale);
    float tone = float(cellHash(ivec2(floor(b)), uScale, uSeed) & 255u) / 255.;
    h = smoothstep(.003, .009, min(edge.x, edge.y)) * (.55 + .25 * tone + .2 * h);
  }
  h = max(h - uLevel, 0.) / (1. - uLevel);
  // Ease out of the flat part; a hard crease at the water line sparkles in the sun.
  o = vec4(uLevel > 0. ? h * h * 1.15 / (h + .15) : h);
}`;

const MAPS_FS = HEAD + `
in vec2 vUv;
layout(location = 0) out vec4 oAlbedo; layout(location = 1) out vec4 oNormal; layout(location = 2) out vec4 oOrm;
uniform sampler2D uHeight; uniform float uBump, uAo; uniform vec3 uLow, uHigh; uniform vec2 uRough, uMetal;
float H(ivec2 p) { ivec2 s = textureSize(uHeight, 0); return texelFetch(uHeight, (p + s) % s, 0).r; }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); float size = float(textureSize(uHeight, 0).x), h = H(p);
  vec2 slope = vec2(H(p + ivec2(1, 0)) - H(p - ivec2(1, 0)), H(p + ivec2(0, 1)) - H(p - ivec2(0, 1))) * .5 * size;
  vec3 n = normalize(vec3(-slope * uBump, 1.));
  float shut = 0.;
  for (int i = 0; i < 32; i++) {
    vec2 d = disc(i, 32, 0.) * size * .03;
    // Sine of the angle up to the neighbour: how much sky it hides.
    float rise = (H(p + ivec2(d)) - h) * uBump, run = length(d) / size;
    shut += max(0., rise / sqrt(rise * rise + run * run + 1e-9));
  }
  oAlbedo = vec4(mix(uLow, uHigh, h), 1.);
  oNormal = vec4((n * 127. + 128.) / 255., 1.);
  oOrm = vec4(clamp(1. - uAo * shut / 16., 0., 1.), mix(uRough.x, uRough.y, h), mix(uMetal.x, uMetal.y, h), 1.);
}`;

// One face of a cube map. Rows follow the cube-map layout in the OpenGL ES specification.
const CUBE_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform int uFace;
vec3 direction() {
  vec2 s = vUv * 2. - 1.;
  if (uFace == 0) return normalize(vec3(1, -s.y, -s.x)); if (uFace == 1) return normalize(vec3(-1, -s.y, s.x));
  if (uFace == 2) return normalize(vec3(s.x, 1, s.y));   if (uFace == 3) return normalize(vec3(s.x, -1, -s.y));
  if (uFace == 4) return normalize(vec3(s.x, -s.y, 1));  return normalize(vec3(-s.x, -s.y, -1));
}
mat3 basis(vec3 n) { vec3 t = normalize(cross(abs(n.y) < .99 ? vec3(0, 1, 0) : vec3(1, 0, 0), n)); return mat3(t, cross(n, t), n); }
vec2 hammersley(uint i, uint n) {
  uint b = i; b = (b << 16u) | (b >> 16u); b = ((b & 0x55555555u) << 1u) | ((b & 0xAAAAAAAAu) >> 1u);
  b = ((b & 0x33333333u) << 2u) | ((b & 0xCCCCCCCCu) >> 2u); b = ((b & 0x0F0F0F0Fu) << 4u) | ((b & 0xF0F0F0F0u) >> 4u);
  b = ((b & 0x00FF00FFu) << 8u) | ((b & 0xFF00FF00u) >> 8u);
  return vec2(float(i) / float(n), float(b) * 2.3283064365386963e-10);
}
`;

const EQUIRECT_FS = CUBE_FS + `
uniform sampler2D uImage;
void main() { vec3 d = direction(); o = vec4(textureLod(uImage, vec2(atan(d.z, d.x) / (2. * PI) + .5, acos(clamp(d.y, -1., 1.)) / PI), 0.).rgb, 1.); }`;

// Single-scattering atmosphere, evaluated once per sky change and stored as HDR.
const ATMOSPHERE_FS = CUBE_FS + NOISE + `
uniform vec3 uSun, uSunColor; uniform float uClouds;
const float R = 6371e3, TOP = 6471e3; const vec3 RAY = vec3(5.5e-6, 13e-6, 22.4e-6); const float MIE = 21e-6;
float leave(vec3 p, vec3 d) { float b = dot(p, d); return -b + sqrt(max(b * b - dot(p, p) + TOP * TOP, 0.)); }
vec3 atmosphere(vec3 d) {
  vec3 p = vec3(0, R + 500., 0), ray = vec3(0), mie = vec3(0); float len = leave(p, d) / 24.; vec2 depth = vec2(0);
  for (int i = 0; i < 24; i++) {
    vec3 q = p + d * len * (float(i) + .5); float h = length(q) - R;
    vec2 rho = exp(-h / vec2(8000., 1200.)) * len; depth += rho;
    float sl = leave(q, uSun) / 8.; vec2 sd = vec2(0);
    for (int j = 0; j < 8; j++) sd += exp(-max(length(q + uSun * sl * (float(j) + .5)) - R, 0.) / vec2(8000., 1200.)) * sl;
    vec3 t = exp(-(RAY * (depth.x + sd.x) + MIE * 1.1 * (depth.y + sd.y)));
    ray += rho.x * t; mie += rho.y * t;
  }
  float mu = dot(d, uSun), g = .76;
  return 22. * (ray * RAY * 3. / (16. * PI) * (1. + mu * mu)
    + mie * MIE * 3. / (8. * PI) * ((1. - g * g) * (1. + mu * mu)) / ((2. + g * g) * pow(1. + g * g - 2. * g * mu, 1.5)));
}
void main() {
  vec3 d = direction(), up = normalize(vec3(d.x, max(d.y, .002), d.z)), sky = atmosphere(up);
  if (uClouds > 0. && d.y > 0.) {
    vec2 p = d.xz / (d.y + .15) * 1.5 + 64.;
    float c = smoothstep(.55 - uClouds * .6, 1.05 - uClouds * .6, fbm(p, ivec2(256), 6, 9, false) + .5) * smoothstep(.02, .25, d.y);
    sky = mix(sky, uSunColor * .09 + sky * .6, c * .85);
  }
  float grey = dot(sky, vec3(.3, .6, .1));
  sky = mix(sky, grey * vec3(.34, .32, .3), smoothstep(0., -.08, d.y));
  o = vec4(min(sky, 100.), 1.);
}`;

// Photo studio: a grey room with softboxes. Metal and glass need dark surroundings with bright, hard-edged lights.
const STUDIO_FS = CUBE_FS + `
float card(vec3 d, vec3 to, vec2 size) {
  vec3 z = normalize(to), x = normalize(cross(vec3(0, 1, 0), z)), y = cross(z, x); float t = dot(d, z);
  vec2 q = abs(vec2(dot(d, x), dot(d, y)) / max(t, .001)) - size; return t > 0. ? 1. - smoothstep(-.02, .02, max(q.x, q.y)) : 0.;
}
void main() {
  vec3 d = direction(), c = mix(vec3(.045, .048, .053), vec3(.09, .095, .104), smoothstep(-.1, .4, d.y)) * mix(1., .4, smoothstep(.4, 1., d.y));
  c = mix(c, vec3(.05, .052, .056), smoothstep(0., -.5, d.y));
  c += vec3(4., 3.85, 3.6) * card(d, vec3(-1, .9, .7), vec2(.42, .55)) + vec3(1.4, 1.55, 1.8) * card(d, vec3(1.2, .7, -.1), vec2(.22, .7)) + vec3(1.8) * card(d, vec3(.05, 1., -.45), vec2(.9, .16));
  o = vec4(c, 1.);
}`;

// Pre-blurred sky. uRough < 0 stores diffuse light, otherwise the reflection for that roughness.
const FILTER_FS = CUBE_FS + `
uniform samplerCube uSky; uniform float uRough;
void main() {
  vec3 n = direction(), sum = vec3(0); mat3 b = basis(n); float weight = 0., size = float(textureSize(uSky, 0).x);
  const uint N = 128u;
  for (uint i = 0u; i < N; i++) {
    vec2 x = hammersley(i, N); float a = 2. * PI * x.x, cosT, pdf, w; vec3 l;
    if (uRough < 0.) {
      cosT = sqrt(1. - x.y); float s = sqrt(x.y); l = b * vec3(cos(a) * s, sin(a) * s, cosT); pdf = cosT / PI; w = 1.;
    } else {
      float a2 = max(pow(uRough, 4.), 1e-6); cosT = sqrt((1. - x.y) / (1. + (a2 - 1.) * x.y)); float s = sqrt(max(1. - cosT * cosT, 0.));
      vec3 h = b * vec3(cos(a) * s, sin(a) * s, cosT); l = reflect(-n, h); w = dot(n, l);
      float q = cosT * cosT * (a2 - 1.) + 1.; pdf = a2 / (4. * PI * q * q);
    }
    if (w <= 0.) continue;
    // Reading a blurrier level for unlikely directions removes the bright speckles.
    float lod = uRough == 0. ? 0. : max(0., .5 * log2(6. * size * size / (4. * PI * float(N) * max(pdf, 1e-5))) + 1.);
    sum += textureLod(uSky, l, lod).rgb * w; weight += w;
  }
  o = vec4(sum / weight, 1.);
}`;

const MESH_VS = `#version 300 es
layout(location = 0) in vec3 aPos; layout(location = 1) in vec3 aNormal; layout(location = 2) in vec2 aUv;
uniform mat4 uModel, uView, uProj; uniform vec2 uUvScale;
out vec3 vPos, vNormal, vLocal, vLocalNormal; out vec2 vUv;
void main() {
  vLocal = aPos; vLocalNormal = aNormal;
  vec4 p = uModel * vec4(aPos, 1.); vPos = p.xyz; vUv = aUv * uUvScale;
  // Cofactor matrix: correct normals even when the scale is uneven.
  vNormal = mat3(cross(uModel[1].xyz, uModel[2].xyz), cross(uModel[2].xyz, uModel[0].xyz), cross(uModel[0].xyz, uModel[1].xyz)) * aNormal;
  gl_Position = uProj * uView * p;
}`;

const DEPTH_FS = `#version 300 es
void main() {}`;

const MESH_FS = HEAD + `
in vec3 vPos, vNormal, vLocal, vLocalNormal; in vec2 vUv; out vec4 o;
uniform mat4 uModel, uView, uShadowMat;
uniform vec3 uEye, uColor, uSunDir, uSunColor, uEmissive, uScatterColor;
uniform vec4 uClip;
uniform vec2 uResolution;
uniform float uRoughness, uMetalness, uNormalScale, uAoStrength, uEnvironment, uSoftness, uShadowSize, uScatterRadius, uTile, uTransmission, uThickness;
uniform int uGrain;
uniform bool uShadows, uPlanar, uHasBehind;
uniform sampler2D uAlbedoMap, uNormalMap, uRoughnessMap, uAoMap, uMetalnessMap, uScreenAo, uReflection, uShadowDepth, uBehind;
uniform sampler2DShadow uShadowTest;
uniform samplerCube uSpecular, uDiffuse;

// Projected textures: maps are laid on from three sides and blended, so a mesh needs no UVs.
vec3 side, flatPos;
// Turns the grain axis to Y. Swapping twice gives the original back.
vec3 swapGrain(vec3 v) { return uGrain == 0 ? v.yxz : uGrain == 2 ? v.xzy : v; }
vec4 tex(sampler2D m) {
  if (uTile <= 0.) return texture(m, vUv);
  return side.x * texture(m, flatPos.zy) + side.y * texture(m, flatPos.xz) + side.z * texture(m, flatPos.xy);
}
vec3 bump(vec2 uv) { vec3 t = (texture(uNormalMap, uv).xyz * 255. - 128.) / 127.; t.xy *= uNormalScale; return t; }

// Tangent frame from screen derivatives, so meshes need UVs but no tangent data.
vec3 bumped(vec3 n) {
  if (uTile > 0.) {
    vec3 m = normalize(swapGrain(vLocalNormal)), x = bump(flatPos.zy), y = bump(flatPos.xz), z = bump(flatPos.xy);
    m = side.x * vec3(x.xy + m.zy, x.z * m.x).zyx + side.y * vec3(y.xy + m.xz, y.z * m.y).xzy + side.z * vec3(z.xy + m.xy, z.z * m.z);
    mat3 c = mat3(cross(uModel[1].xyz, uModel[2].xyz), cross(uModel[2].xyz, uModel[0].xyz), cross(uModel[0].xyz, uModel[1].xyz));
    return normalize(c * swapGrain(m));
  }
  vec3 t = bump(vUv);
  vec3 px = dFdx(vPos), py = dFdy(vPos); vec2 ux = dFdx(vUv), uy = dFdy(vUv);
  vec3 a = cross(py, n), b = cross(n, px), T = a * ux.x + b * uy.x, B = a * ux.y + b * uy.y;
  float len = max(dot(T, T), dot(B, B));
  if (len < 1e-20) return n;
  // The sign flips in mirrored passes; without it, bumps in reflections turn inside out.
  float s = sign(dot(cross(px, py), n)) * inversesqrt(len);
  return normalize(T * s * t.x + B * s * t.y + n * t.z);
}

// Contact-hardening shadow: find what blocks the sun, then blur by how far away it is.
float shadow(vec3 p, vec3 n, float turn) {
  if (!uShadows) return 1.;
  float texel = 1. / float(textureSize(uShadowDepth, 0).x);
  vec3 s = (uShadowMat * vec4(p + n * texel * uShadowSize * 1.5, 1.)).xyz * .5 + .5;
  if (any(greaterThan(abs(s.xy - .5), vec2(.5)))) return 1.;
  // Follow the receiver's own slope across the blur, so wide blurs do not shadow their own surface.
  vec3 nl = normalize(mat3(uShadowMat) * n); vec2 slope = clamp(nl.xy / max(-nl.z, .1), -4., 4.);
  float reach = clamp(s.z * uSoftness * .5, texel * 2., .12), sum = 0., hits = 0.;
  for (int i = 0; i < 16; i++) {
    vec2 d = disc(i, 16, turn) * reach; float z = texture(uShadowDepth, s.xy + d).r;
    if (z < s.z + dot(slope, d) - texel) { sum += z; hits++; }
  }
  if (hits == 0.) return 1.;
  float blur = clamp((s.z - sum / hits) * uSoftness * .5, texel * 1.5, .12), lit = 0.;
  for (int i = 0; i < 32; i++) {
    vec2 d = disc(i, 32, turn) * blur;
    lit += texture(uShadowTest, vec3(s.xy + d, min(s.z + dot(slope, d) - texel * .5, .99999)));
  }
  return lit / 32.;
}

// How much material the sunlight crossed before reaching this point, read from the shadow map.
float thickness(vec3 p, vec3 n, float turn) {
  if (!uShadows) return 1e3;
  vec3 s = (uShadowMat * vec4(p - n * uScatterRadius * .1, 1.)).xyz * .5 + .5; float sum = 0.;
  for (int i = 0; i < 12; i++) sum += max(0., s.z - texture(uShadowDepth, s.xy + disc(i, 12, turn) * uScatterRadius * .5 / uShadowSize).r);
  return sum / 12. * uShadowSize;
}

void main() {
  if (dot(vec4(vPos, 1.), uClip) < -.001) discard;
  flatPos = swapGrain(vLocal) / max(uTile, 1e-6); side = pow(abs(normalize(swapGrain(vLocalNormal))), vec3(6)); side /= side.x + side.y + side.z;
  vec3 ng = normalize(vNormal), n = bumped(ng), v = normalize(uEye - vPos), l = uSunDir, h = normalize(v + l);
  float turn = dither(gl_FragCoord.xy);

  vec3 base = uColor * tex(uAlbedoMap).rgb;
  float rough = clamp(uRoughness * tex(uRoughnessMap).g, .045, 1.);
  float metal = uMetalness * tex(uMetalnessMap).b;
  // Widen the highlight where normals change faster than pixels can show; stops distant sparkle.
  vec3 nx = dFdx(n), ny = dFdy(n);
  rough = sqrt(sqrt(min(pow(rough, 4.) + min(.5 * (dot(nx, nx) + dot(ny, ny)), .18), 1.)));

  float nv = max(dot(n, v), 1e-4), nlRaw = dot(n, l), nl = max(nlRaw, 0.), nh = max(dot(n, h), 0.);
  vec3 f0 = mix(vec3(.04), base, metal), diffuse = base * (1. - metal) * (1. - uTransmission);
  bool waxy = uScatterRadius > 0.;

  // Direct sun: Lambert plus GGX.
  float a2 = pow(rough, 4.), q = nh * nh * (a2 - 1.) + 1.;
  float D = a2 / (PI * q * q), V = .5 / (nl * sqrt(nv * nv * (1. - a2) + a2) + nv * sqrt(nl * nl * (1. - a2) + a2) + 1e-5);
  vec3 F = f0 + (1. - f0) * pow(1. - max(dot(v, h), 0.), 5.);
  float lit = nl > 0. || waxy ? shadow(vPos, ng, turn) : 0.;
  vec3 sunDiffuse = vec3(nl * lit);
  if (waxy) {
    // Light wraps past the shadow edge, further in the colours that scatter most.
    vec3 wrap = uScatterColor * .5;
    float open = max(lit, shadow(vPos + (ng + l) * uScatterRadius, ng, turn));
    sunDiffuse = max((nlRaw + wrap) / ((1. + wrap) * (1. + wrap)), 0.) * open;
    // Light entering the far side fades with the thickness it has crossed.
    sunDiffuse += uScatterColor * exp(-thickness(vPos, ng, turn) / (uScatterRadius * max(uScatterColor, .04))) * clamp(.35 - nlRaw, 0., 1.);
  }
  vec3 col = uSunColor * (diffuse * (1. - F) / PI * sunDiffuse + D * V * F * nl * lit);

  // Sky light. Occlusion darkens this part only, never the sun.
  float ao = mix(1., tex(uAoMap).r, uAoStrength) * texture(uScreenAo, gl_FragCoord.xy / uResolution).r;
  vec4 r = rough * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  vec2 ab = vec2(-1.04, 1.04) * (min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y) + r.zw;
  vec3 spec = f0 * ab.x + ab.y, sky = texture(uDiffuse, n).rgb;
  if (waxy) sky = mix(sky, texture(uDiffuse, -n).rgb, .35 * uScatterColor);
  vec3 mirror = textureLod(uSpecular, reflect(-v, n), rough * 5.).rgb * uEnvironment;
  if (uPlanar) {
    vec2 uv = gl_FragCoord.xy / uResolution + (mat3(uView) * (n - ng)).xy * .15; mirror = vec3(0);
    // shortcut: blur depends on roughness, not on distance to the reflected object; trace rays if that matters.
    for (int i = 0; i < 8; i++) mirror += textureLod(uReflection, uv + disc(i, 8, turn) * rough * .06, rough * 6.).rgb / 8.;
  }
  float specAo = clamp(pow(nv + ao, exp2(-16. * rough - 1.)) - 1. + ao, 0., 1.);
  col += diffuse * (1. - spec) * sky * uEnvironment * ao + mirror * spec * specAo;
  if (uTransmission > 0.) {
    // Glass: what is behind, shifted by the bend of the surface. More glass at the rim means deeper colour.
    vec3 behind = uHasBehind
      ? textureLod(uBehind, gl_FragCoord.xy / uResolution - (mat3(uView) * n).xy * uThickness / max(length(uEye - vPos), .01), rough * 6.).rgb
      : textureLod(uSpecular, refract(-v, n, .75), rough * 5.).rgb * uEnvironment;
    col += behind * pow(base, vec3(1. + 2. * (1. - nv))) * (1. - spec) * uTransmission;
  }
  o = vec4(min(col + uEmissive, 1e3), 1.);
}`;

const SKY_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform samplerCube uSky; uniform mat4 uView; uniform vec2 uTan; uniform vec3 uSunDir, uDisc; uniform float uEnvironment;
void main() {
  vec3 d = normalize(transpose(mat3(uView)) * vec3((vUv * 2. - 1.) * uTan, -1.));
  o = vec4((texture(uSky, d).rgb + uDisc * smoothstep(.99985, .99995, dot(d, uSunDir)) * step(0., d.y)) * uEnvironment, 1.);
}`;

const VIEW_POS = `
uniform sampler2D uDepth; uniform vec2 uTan, uRange;
float linearZ(ivec2 p) { float z = texelFetch(uDepth, clamp(p, ivec2(0), textureSize(uDepth, 0) - 1), 0).r * 2. - 1.; return 2. * uRange.x * uRange.y / (uRange.y + uRange.x - z * (uRange.y - uRange.x)); }
`;

const AO_FS = HEAD + VIEW_POS + `
out vec4 o; uniform float uRadius, uIntensity;
vec3 at(ivec2 p) { return vec3(((vec2(p) + .5) / vec2(textureSize(uDepth, 0)) * 2. - 1.) * uTan, -1.) * linearZ(p); }
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); vec3 c = at(p);
  if (-c.z > uRange.y * .99) { o = vec4(1); return; }
  // Take the smaller step on each axis, so normals do not smear across object edges.
  vec3 l = c - at(p - ivec2(1, 0)), r = at(p + ivec2(1, 0)) - c, d = c - at(p - ivec2(0, 1)), u = at(p + ivec2(0, 1)) - c;
  vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
  float turn = dither(gl_FragCoord.xy), r2 = uRadius * uRadius, sum = 0.;
  float px = min(uRadius / (-c.z * uTan.y) * .5 * float(textureSize(uDepth, 0).y), 160.);
  for (int i = 0; i < 16; i++) {
    vec3 q = at(p + ivec2(disc(i, 16, turn) * px)) - c; float qq = dot(q, q), f = max(1. - qq / r2, 0.);
    sum += f * max(dot(q, n) - .002 * -c.z, 0.) / sqrt(qq + 1e-6);
  }
  o = vec4(clamp(1. - uIntensity * sum / 8., 0., 1.));
}`;

const AO_BLUR_FS = HEAD + VIEW_POS + `
out vec4 o; uniform sampler2D uAo;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy); float z = linearZ(p), sum = 0., w = 0.;
  for (int y = -2; y < 3; y++) for (int x = -2; x < 3; x++) {
    ivec2 q = clamp(p + ivec2(x, y), ivec2(0), textureSize(uAo, 0) - 1);
    float k = max(0., 1. - abs(linearZ(q) - z) / (z * .03)) + 1e-4; sum += texelFetch(uAo, q, 0).r * k; w += k;
  }
  o = vec4(sum / w);
}`;

const OUTPUT_FS = HEAD + `
in vec2 vUv; out vec4 o; uniform sampler2D uImage; uniform float uExposure;
void main() {
  vec3 c = texture(uImage, vUv).rgb * uExposure;
  c = clamp(c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14), 0., 1.);
  c = mix(12.92 * c, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  o = vec4(c + (dither(gl_FragCoord.xy) - .5) / 255., 1.);
}`;

// ───────────────────────────── engine ─────────────────────────────

const NOISE_TYPES = ['fbm', 'ridged', 'cells', 'wood', 'weave', 'brick', 'veins'];
const SPECULAR_SIZE = 256, SPECULAR_LEVELS = 6;

export class Engine {
  camera = { position: [0, 2, 6], target: [0, 0.5, 0], fov: 45, near: 0.1, far: 500 };
  sun = { direction: [0, 1, 0], color: [0, 0, 0] };
  exposure = 1;
  /** Brightness of the sky and all light that comes from it. */
  environment = 1;
  /** `softness` is the apparent width of the sun: 0.01 is hard, 0.2 is an overcast blur. */
  shadows = { enabled: true, softness: 0.06 };
  ao = { enabled: true, radius: 0.5, intensity: 1.2 };
  reflections = { enabled: true, scale: 0.5 };
  meshes = [];
  #programs = {};
  #buffers = new Map();
  #mirrors = new Map();
  #disc = [0, 0, 0];
  #frame = 0;
  #events = new AbortController();

  constructor(canvas, { pixelRatio = Math.min(globalThis.devicePixelRatio ?? 1, 2), shadowMapSize = 2048 } = {}) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('HALO 3D Engine: this browser or device does not support WebGL2');
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('HALO 3D Engine: this device cannot render to HDR textures (EXT_color_buffer_float)');
    this.canvas = canvas; this.gl = gl; this.pixelRatio = pixelRatio;
    this.anisotropy = gl.getExtension('EXT_texture_filter_anisotropic');
    this.white = this.#pixel([255, 255, 255, 255]);
    this.flat = this.#pixel([128, 128, 255, 255]);
    // shortcut: a lost GPU context stops drawing and is not rebuilt; make a new Engine to recover.
    canvas.addEventListener('webglcontextlost', () => this.stop(), { signal: this.#events.signal });

    this.compare = gl.createSampler();
    for (const [k, v] of [[gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL], [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.samplerParameteri(this.compare, k, v);
    this.shadowSize = shadowMapSize;
    this.shadowMap = this.#depthTexture(shadowMapSize, shadowMapSize);
    this.shadowFbo = this.#framebuffer([], this.shadowMap);

    this.scratch = gl.createFramebuffer();
    this.specularCube = this.#cube(SPECULAR_SIZE, SPECULAR_LEVELS);
    this.diffuseCube = this.#cube(16, 1);
    this.setSky();
  }

  // ── scene ──

  /**
   * Material: color, roughness, metalness, emissive, albedoMap, normalMap, normalScale, roughnessMap (green),
   * aoMap (red), aoStrength, metalnessMap (blue), uvScale, reflective, subsurface: { color, radius },
   * transmission (glass), thickness, tile (metres per repeat, projected without UVs), grain ('x', 'y' or 'z').
   * `parent` is any { position, rotation, scale } the mesh should follow; `local` is an extra matrix applied first.
   */
  add(geometry, material = {}, { position = [0, 0, 0], rotation = [0, 0, 0], scale = 1, parent, local, castShadow = !material.reflective && !material.transmission } = {}) {
    const mesh = { geometry, material, position, rotation, scale, parent, local, castShadow };
    this.meshes.push(mesh);
    return mesh;
  }

  /** Removes the mesh, and frees its geometry once no other mesh uses it. */
  remove(mesh) {
    this.meshes = this.meshes.filter((m) => m !== mesh);
    const buffers = this.#buffers.get(mesh.geometry);
    if (buffers && !this.meshes.some((m) => m.geometry === mesh.geometry)) {
      this.gl.deleteVertexArray(buffers.vao);
      for (const b of buffers.all) this.gl.deleteBuffer(b);
      this.#buffers.delete(mesh.geometry);
    }
    this.#dropMirror(mesh);
  }

  // ── textures ──

  /** Load an image. Set srgb for colour maps only. Set flipY: false for textures made for glTF. */
  async loadTexture(url, { srgb = false, flipY = true } = {}) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    await img.decode().catch(() => { throw new Error(`HALO 3D Engine: could not load image ${url}`); });
    const { gl } = this, tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, flipY);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    this.#tiling();
    return tex;
  }

  /**
   * Bake a seamless material from noise on the GPU. Returns map slots ready to spread into a material.
   * Two-value options run from the lowest point of the surface to the highest. `scale` may be [across, along].
   */
  bakeNoise({ type = 'fbm', size = 1024, scale = 4, octaves = 6, seed = 1, warp = 0, level = 0, bump = 0.05, ao = 1,
    colors = ['#808080', '#ffffff'], roughness = [1, 1], metalness = [0, 0] } = {}) {
    if (!NOISE_TYPES.includes(type)) throw new Error(`HALO 3D Engine: noise type must be one of ${NOISE_TYPES.join(', ')}`);
    const repeat = Array.isArray(scale) ? scale : [scale, scale];
    if (!repeat.every((n) => Number.isInteger(n) && n > 0)) throw new Error('HALO 3D Engine: noise scale must be a whole number, or two of them, or the map will not tile');
    if (type === 'weave' && repeat.some((n) => n % 2) || type === 'brick' && repeat[1] % 2) throw new Error(`HALO 3D Engine: ${type} needs an even scale, or the map will not tile`);
    const { gl } = this;
    // 32-bit height: 16-bit steps show up as terraces in the normal map.
    const height = this.#texture(gl.R32F, size, size, gl.NEAREST);
    const heightFbo = this.#framebuffer([height]);
    this.#screen('height', HEIGHT_FS, heightFbo, size, size,
      { uType: NOISE_TYPES.indexOf(type), uScale: repeat, uOctaves: octaves, uSeed: seed, uWarp: warp, uLevel: level });
    const [albedoMap, normalMap, orm] = [gl.SRGB8_ALPHA8, gl.RGBA8, gl.RGBA8].map((f) => this.#texture(f, size, size, gl.LINEAR, Math.floor(Math.log2(size)) + 1));
    const fbo = this.#framebuffer([albedoMap, normalMap, orm]);
    this.#screen('maps', MAPS_FS, fbo, size, size,
      { uHeight: height, uBump: bump, uAo: ao, uLow: color(colors[0]), uHigh: color(colors[1]), uRough: roughness, uMetal: metalness });
    for (const t of [albedoMap, normalMap, orm]) { gl.bindTexture(gl.TEXTURE_2D, t); this.#tiling(); }
    gl.deleteFramebuffer(heightFbo); gl.deleteFramebuffer(fbo); gl.deleteTexture(height);
    return { albedoMap, normalMap, roughnessMap: orm, aoMap: orm, metalnessMap: orm };
  }

  // ── sky ──

  /** Physically based HDR sky. Also points and colours the sun to match. */
  setSky({ sunDirection = [0.5, 0.5, 0.4], clouds = 0.4 } = {}) {
    const direction = normalize(sunDirection), air = 1 / (Math.max(direction[1], 0) + 0.03);
    const light = [0.069, 0.129, 0.205].map((t) => (direction[1] > 0 ? 9 * Math.exp(-t * air) : 0));
    this.sun = { direction, color: light };
    this.#disc = light.map((c) => c * 40);
    this.#bakeSky(512, 'atmosphere', ATMOSPHERE_FS, { uSun: direction, uSunColor: light, uClouds: clouds });
  }

  /** Grey photo studio with softboxes, for products and materials. */
  setStudio() {
    this.sun = { direction: normalize([-1, 0.9, 0.7]), color: [2.8, 2.7, 2.5] };
    this.#disc = [0, 0, 0];
    this.#bakeSky(512, 'studio', STUDIO_FS, {});
  }

  /** Load a Radiance .hdr panorama from a URL, File or Blob. Its sun becomes the shadow-casting light. */
  async loadHDRI(source) {
    let blob = source;
    if (!(source instanceof Blob)) {
      blob = await fetch(source);
      if (!blob.ok) throw new Error(`HALO 3D Engine: could not load ${source} (HTTP ${blob.status})`);
    }
    const image = parseHDR(await blob.arrayBuffer()), { gl } = this;
    if (Math.max(image.width, image.height) > gl.getParameter(gl.MAX_TEXTURE_SIZE)) throw new Error(`HALO 3D Engine: ${image.width}px panorama is too large for this device`);
    this.sun = extractSun(image);
    this.#disc = [0, 0, 0];
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, image.width, image.height, 0, gl.RGBA, gl.FLOAT, image.data);
    this.#filter(gl.LINEAR, gl.LINEAR);
    this.#bakeSky(Math.min(1024, Math.max(256, 2 ** Math.round(Math.log2(image.width / 4)))), 'equirect', EQUIRECT_FS, { uImage: tex });
    gl.deleteTexture(tex);
  }

  #bakeSky(size, name, fs, uniforms) {
    const { gl } = this;
    if (this.skySize !== size) {
      gl.deleteTexture(this.skyCube ?? null);
      this.skyCube = this.#cube(size, Math.log2(size) + 1);
      this.skySize = size;
    }
    const faces = (cube, level, px, ...pass) => {
      for (let face = 0; face < 6; face++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, this.scratch);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, cube, level);
        this.#screen(pass[0], pass[1], this.scratch, px, px, { ...pass[2], uFace: face });
      }
    };
    faces(this.skyCube, 0, size, name, fs, uniforms);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, this.skyCube);
    gl.generateMipmap(gl.TEXTURE_CUBE_MAP);
    for (let i = 0; i < SPECULAR_LEVELS; i++) faces(this.specularCube, i, SPECULAR_SIZE >> i, 'filter', FILTER_FS, { uSky: this.skyCube, uRough: i / (SPECULAR_LEVELS - 1) });
    faces(this.diffuseCube, 0, 16, 'filter', FILTER_FS, { uSky: this.skyCube, uRough: -1 });
  }

  // ── frame ──

  /** Run `update(deltaSeconds, elapsedSeconds)` and draw, every frame. */
  start(update = () => {}) {
    this.stop();
    let last, elapsed = 0;
    const tick = (now) => {
      this.#frame = requestAnimationFrame(tick);
      const dt = Math.min((now - (last ?? now)) / 1000, 0.1);
      last = now;
      update(dt, elapsed += dt);
      this.render();
    };
    this.#frame = requestAnimationFrame(tick);
  }

  stop() { cancelAnimationFrame(this.#frame); }

  render() {
    const { gl, canvas, camera: c } = this;
    const w = Math.max(1, Math.round(canvas.clientWidth * this.pixelRatio)), h = Math.max(1, Math.round(canvas.clientHeight * this.pixelRatio));
    if (w !== canvas.width || h !== canvas.height || !this.targets) this.#resize(w, h);
    for (const m of this.meshes) {
      m.matrix = m.local ? mul(modelMatrix(m), m.local) : modelMatrix(m);
      for (let p = m.parent; p; p = p.parent) m.matrix = mul(modelMatrix(p), m.matrix);
    }

    const t = this.targets, tan = Math.tan(c.fov * Math.PI / 360), uTan = [tan * w / h, tan], uRange = [c.near, c.far];
    const view = { view: lookAt(c.position, c.target), proj: perspective(tan, w / h, c.near, c.far), eye: c.position, uTan };
    this.#shadowPass();

    for (const m of this.#mirrors.keys()) if (!m.material.reflective) this.#dropMirror(m);
    const mirrors = new Map();
    if (this.reflections.enabled) for (const m of this.meshes) if (m.material.reflective) {
      const tex = this.#reflect(m, view, Math.max(1, Math.round(w * this.reflections.scale)), Math.max(1, Math.round(h * this.reflections.scale)));
      if (tex) mirrors.set(m, tex);
    }

    if (this.ao.enabled) {
      this.#depthPass(t.depthFbo, w, h, this.meshes.filter((m) => !m.material.transmission), view.view, view.proj);
      this.#screen('ao', AO_FS, t.aoFbo, w, h, { uDepth: t.depth, uTan, uRange, uRadius: this.ao.radius, uIntensity: this.ao.intensity });
      this.#screen('aoBlur', AO_BLUR_FS, t.blurFbo, w, h, { uDepth: t.depth, uTan, uRange, uAo: t.ao });
    }

    this.#scene(t.sceneFbo, w, h, view, { screenAo: this.ao.enabled ? t.blur : this.white, mirrors, behind: true });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.sceneFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.colorFbo);
    gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    this.#screen('output', OUTPUT_FS, null, w, h, { uImage: t.color, uExposure: this.exposure });
  }

  /** Free the GPU. The canvas can be given to a new Engine only after being replaced. */
  dispose() {
    this.stop();
    this.#events.abort();
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }

  // Fit the light's view to the shadow casters. Seen along the light, a shadow never leaves its caster's outline.
  #shadowPass() {
    const casters = this.meshes.filter((m) => m.castShadow);
    this.shadowBox = null;
    if (!this.shadows.enabled || !casters.length || !Math.max(...this.sun.color)) return;
    const spheres = casters.map((m) => {
      const x = m.matrix, c = m.geometry.center;
      return [[0, 1, 2].map((i) => x[i] * c[0] + x[i + 4] * c[1] + x[i + 8] * c[2] + x[i + 12]),
        m.geometry.radius * Math.max(...[0, 4, 8].map((i) => Math.hypot(x[i], x[i + 1], x[i + 2])))];
    });
    const lo = [0, 1, 2].map((i) => Math.min(...spheres.map(([p, r]) => p[i] - r)));
    const center = lo.map((v, i) => (v + Math.max(...spheres.map(([p, r]) => p[i] + r))) / 2);
    const R = 1.05 * Math.max(...spheres.map(([p, r]) => Math.hypot(...sub(p, center)) + r));
    const dir = normalize(this.sun.direction);
    const view = lookAt(center.map((v, i) => v + dir[i] * R), center);
    const proj = new Float32Array([1 / R, 0, 0, 0, 0, 1 / R, 0, 0, 0, 0, -1 / R, 0, 0, 0, -1, 1]);
    this.shadowBox = { matrix: mul(proj, view), size: 2 * R };
    const { gl } = this;
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(1.5, 2);
    this.#depthPass(this.shadowFbo, this.shadowSize, this.shadowSize, casters, view, proj, false);
    gl.disable(gl.POLYGON_OFFSET_FILL);
  }

  #reflect(mesh, view, w, h) {
    const { gl } = this, n = normalize(mesh.matrix.subarray(4, 7)), d = -dot(n, mesh.matrix.subarray(12, 15));
    const side = dot(n, view.eye) + d;
    if (side <= 0) return null;
    let m = this.#mirrors.get(mesh);
    if (m?.w !== w || m?.h !== h) {
      this.#dropMirror(mesh);
      const color = this.#texture(gl.RGBA16F, w, h, gl.LINEAR, Math.floor(Math.log2(Math.max(w, h))) + 1), depth = this.#renderbuffer(gl.DEPTH_COMPONENT24, w, h);
      m = { w, h, color, depth, fbo: this.#framebuffer([color], depth) };
      this.#mirrors.set(mesh, m);
    }
    const flip = new Float32Array([
      1 - 2 * n[0] * n[0], -2 * n[0] * n[1], -2 * n[0] * n[2], 0, -2 * n[0] * n[1], 1 - 2 * n[1] * n[1], -2 * n[1] * n[2], 0,
      -2 * n[0] * n[2], -2 * n[1] * n[2], 1 - 2 * n[2] * n[2], 0, -2 * n[0] * d, -2 * n[1] * d, -2 * n[2] * d, 1]);
    const eye = view.eye.map((v, i) => v - 2 * side * n[i]);
    gl.frontFace(gl.CW);
    this.#scene(m.fbo, w, h, { ...view, view: mul(view.view, flip), eye }, { screenAo: this.white, mirrors: new Map(), clip: [...n, d], skip: mesh });
    gl.frontFace(gl.CCW);
    gl.bindTexture(gl.TEXTURE_2D, m.color);
    gl.generateMipmap(gl.TEXTURE_2D);
    return m.color;
  }

  #dropMirror(mesh) {
    const m = this.#mirrors.get(mesh), { gl } = this;
    if (!m) return;
    gl.deleteFramebuffer(m.fbo); gl.deleteTexture(m.color); gl.deleteRenderbuffer(m.depth);
    this.#mirrors.delete(mesh);
  }

  #depthPass(fbo, w, h, meshes, view, proj, cull = true) {
    const { gl } = this, p = this.#program('depth', MESH_VS, DEPTH_FS);
    this.#begin(fbo, w, h, cull);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(p.id);
    this.#set(p, { uView: view, uProj: proj });
    for (const m of meshes) { this.#set(p, { uModel: m.matrix }); this.#draw(m.geometry); }
  }

  #scene(fbo, w, h, { view, proj, eye, uTan }, { screenAo, mirrors, clip = [0, 0, 0, 0], skip, behind }) {
    const { gl, white, sun } = this, p = this.#program('mesh', MESH_VS, MESH_FS), box = this.shadowBox;
    this.#begin(fbo, w, h, true);
    gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.useProgram(p.id);
    const uSunDir = normalize(sun.direction);
    const frame = {
      uView: view, uProj: proj, uEye: eye, uClip: clip, uResolution: [w, h], uSunDir, uSunColor: color(sun.color), uEnvironment: this.environment,
      uShadows: !!box, uShadowMat: box?.matrix ?? view, uShadowSize: box?.size ?? 1, uSoftness: this.shadows.softness,
      uShadowDepth: this.shadowMap, uShadowTest: this.shadowMap, uSpecular: this.specularCube, uDiffuse: this.diffuseCube, uScreenAo: screenAo,
      uHasBehind: false, uBehind: white,
    };
    this.#set(p, frame);
    const glass = this.meshes.filter((m) => m.material.transmission && m !== skip);
    const draw = (m) => {
      const a = m.material, mirror = mirrors.get(m);
      this.#set(p, {
        uModel: m.matrix, uUvScale: [a.uvScale ?? 1, a.uvScale ?? 1].flat().slice(0, 2),
        uColor: color(a.color ?? [1, 1, 1]), uEmissive: color(a.emissive ?? [0, 0, 0]), uRoughness: a.roughness ?? 1, uMetalness: a.metalness ?? (a.metalnessMap ? 1 : 0),
        uNormalScale: a.normalScale ?? 1, uAoStrength: a.aoStrength ?? 1, uAlbedoMap: a.albedoMap ?? white, uNormalMap: a.normalMap ?? this.flat,
        uRoughnessMap: a.roughnessMap ?? white, uAoMap: a.aoMap ?? white, uMetalnessMap: a.metalnessMap ?? white,
        uPlanar: !!mirror, uReflection: mirror ?? white,
        uScatterRadius: a.subsurface?.radius ?? 0, uScatterColor: color(a.subsurface?.color ?? [1, 1, 1]),
        uTile: a.tile ?? 0, uGrain: { x: 0, y: 1, z: 2 }[a.grain ?? 'y'], uTransmission: a.transmission ?? 0, uThickness: a.thickness ?? 0.1,
      });
      this.#draw(m.geometry);
    };
    for (const m of this.meshes) if (m !== skip && !m.material.transmission) draw(m);
    // Drawn last at the far plane, so covered sky costs nothing.
    gl.depthFunc(gl.LEQUAL);
    this.#screen('sky', SKY_FS, fbo, w, h, { uSky: this.skyCube, uView: view, uTan, uSunDir, uDisc: this.#disc, uEnvironment: this.environment }, true);
    gl.depthFunc(gl.LESS);
    if (!glass.length) return;
    // shortcut: glass shows everything solid behind it, but not other glass; peel layers if stacked glass matters.
    if (behind) {
      const t = this.targets;
      if (!t.behind) {
        t.behind = this.#texture(gl.RGBA16F, w, h, gl.LINEAR, Math.floor(Math.log2(Math.max(w, h))) + 1);
        t.behindFbo = this.#framebuffer([t.behind]);
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fbo);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.behindFbo);
      gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, t.behind);
      gl.generateMipmap(gl.TEXTURE_2D);
      Object.assign(frame, { uHasBehind: true, uBehind: t.behind });
    }
    this.#begin(fbo, w, h, true);
    gl.useProgram(p.id);
    this.#set(p, frame);
    glass.forEach(draw);
  }

  // ── WebGL plumbing ──

  #begin(fbo, w, h, cull) {
    const { gl } = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.viewport(0, 0, w, h);
    gl.enable(gl.DEPTH_TEST);
    cull ? gl.enable(gl.CULL_FACE) : gl.disable(gl.CULL_FACE);
  }

  #screen(name, fs, fbo, w, h, uniforms, depth = false) {
    const { gl } = this, p = this.#program(name, SCREEN_VS, fs);
    this.#begin(fbo, w, h, false);
    if (!depth) gl.disable(gl.DEPTH_TEST);
    gl.useProgram(p.id);
    this.#set(p, uniforms);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  #draw(geo) {
    const { gl } = this;
    let buffers = this.#buffers.get(geo);
    if (!buffers) {
      this.#buffers.set(geo, buffers = { vao: gl.createVertexArray(), all: [0, 1, 2, 3].map(() => gl.createBuffer()) });
      gl.bindVertexArray(buffers.vao);
      [[geo.positions, 3], [geo.normals, 3], [geo.uvs, 2]].forEach(([data, n], i) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers.all[i]);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, n, gl.FLOAT, false, 0, 0);
      });
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers.all[3]);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, geo.indices, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(buffers.vao);
    gl.drawElements(gl.TRIANGLES, geo.indices.length, gl.UNSIGNED_INT, 0);
  }

  #program(name, vs, fs) {
    if (this.#programs[name]) return this.#programs[name];
    const { gl } = this, id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(id, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(`HALO 3D Engine: '${name}' shader failed\n${gl.getShaderInfoLog(s)}`);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(`HALO 3D Engine: '${name}' program failed\n${gl.getProgramInfoLog(id)}`);
    gl.useProgram(id);
    const uniforms = {};
    let unit = 0;
    for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
      const { name: key, type } = gl.getActiveUniform(id, i), at = gl.getUniformLocation(id, key);
      const u = uniforms[key] = { type, at };
      if ([gl.SAMPLER_2D, gl.SAMPLER_CUBE, gl.SAMPLER_2D_SHADOW].includes(type)) gl.uniform1i(at, u.unit = unit++);
    }
    return this.#programs[name] = { id, uniforms };
  }

  #set(p, values) {
    const { gl } = this;
    for (const key in values) {
      const u = p.uniforms[key], v = values[key];
      if (!u) continue;
      if (u.unit !== undefined) {
        gl.activeTexture(gl.TEXTURE0 + u.unit);
        gl.bindTexture(u.type === gl.SAMPLER_CUBE ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, v);
        gl.bindSampler(u.unit, u.type === gl.SAMPLER_2D_SHADOW ? this.compare : null);
      } else switch (u.type) {
        case gl.FLOAT: gl.uniform1f(u.at, v); break;
        case gl.INT_VEC2: gl.uniform2iv(u.at, v); break;
        case gl.FLOAT_VEC2: gl.uniform2fv(u.at, v); break;
        case gl.FLOAT_VEC3: gl.uniform3fv(u.at, v); break;
        case gl.FLOAT_VEC4: gl.uniform4fv(u.at, v); break;
        case gl.FLOAT_MAT4: gl.uniformMatrix4fv(u.at, false, v); break;
        default: gl.uniform1i(u.at, v);
      }
    }
  }

  #filter(min, mag, wrap = this.gl.CLAMP_TO_EDGE, target = this.gl.TEXTURE_2D) {
    const { gl } = this;
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, min); gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
  }

  // Settings every surface map needs: mipmaps, repeat, and sharpness at grazing angles.
  #tiling() {
    const { gl, anisotropy: a } = this;
    gl.generateMipmap(gl.TEXTURE_2D);
    this.#filter(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR, gl.REPEAT);
    if (a) gl.texParameterf(gl.TEXTURE_2D, a.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(a.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
  }

  #texture(format, w, h, filter, levels = 1) {
    const { gl } = this, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texStorage2D(gl.TEXTURE_2D, levels, format, w, h);
    this.#filter(levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : filter, filter);
    return t;
  }

  #depthTexture(w, h) { return this.#texture(this.gl.DEPTH_COMPONENT24, w, h, this.gl.NEAREST); }

  #cube(size, levels) {
    const { gl } = this, t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, t);
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, levels, gl.RGBA16F, size, size);
    this.#filter(levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.LINEAR, gl.CLAMP_TO_EDGE, gl.TEXTURE_CUBE_MAP);
    return t;
  }

  #pixel(rgba) {
    const { gl } = this, t = this.#texture(gl.RGBA8, 1, 1, gl.NEAREST);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(rgba));
    return t;
  }

  #renderbuffer(format, w, h, samples = 0) {
    const { gl } = this, r = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, r);
    gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, format, w, h);
    return r;
  }

  #framebuffer(colors, depth) {
    const { gl } = this, f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const attach = (point, x) => (x instanceof WebGLTexture
      ? gl.framebufferTexture2D(gl.FRAMEBUFFER, point, gl.TEXTURE_2D, x, 0) : gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, x));
    colors.forEach((c, i) => attach(gl.COLOR_ATTACHMENT0 + i, c));
    if (depth) attach(gl.DEPTH_ATTACHMENT, depth);
    gl.drawBuffers(colors.length ? colors.map((_, i) => gl.COLOR_ATTACHMENT0 + i) : [gl.NONE]);
    return f;
  }

  #resize(w, h) {
    const { gl, canvas } = this;
    for (const x of Object.values(this.targets ?? {})) {
      if (x instanceof WebGLTexture) gl.deleteTexture(x);
      else if (x instanceof WebGLFramebuffer) gl.deleteFramebuffer(x);
      else gl.deleteRenderbuffer(x);
    }
    canvas.width = w; canvas.height = h;
    const samples = Math.min(4, gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES)?.[0] ?? 0);
    const msColor = this.#renderbuffer(gl.RGBA16F, w, h, samples), msDepth = this.#renderbuffer(gl.DEPTH_COMPONENT24, w, h, samples);
    const color = this.#texture(gl.RGBA16F, w, h, gl.LINEAR), depth = this.#depthTexture(w, h);
    const ao = this.#texture(gl.R8, w, h, gl.LINEAR), blur = this.#texture(gl.R8, w, h, gl.LINEAR);
    this.targets = {
      msColor, msDepth, color, depth, ao, blur, sceneFbo: this.#framebuffer([msColor], msDepth), colorFbo: this.#framebuffer([color]),
      depthFbo: this.#framebuffer([], depth), aoFbo: this.#framebuffer([ao]), blurFbo: this.#framebuffer([blur]),
    };
  }
}

/** Drag, wheel, pinch and arrow keys orbit the camera around its target. Returns a function that removes the controls. */
export function orbit({ camera, canvas }, { minDistance = 1, maxDistance = 50, minHeight = 0.05 } = {}) {
  const stop = new AbortController(), on = (type, fn, extra) => canvas.addEventListener(type, fn, { signal: stop.signal, ...extra });
  const fingers = new Map();
  const move = (dx, dy, zoom = 1) => {
    const o = sub(camera.position, camera.target), r = Math.min(maxDistance, Math.max(minDistance, Math.hypot(...o) * zoom));
    const yaw = Math.atan2(o[0], o[2]) - dx;
    const lowest = Math.asin(Math.max(-0.99, Math.min(0.99, (minHeight - camera.target[1]) / r)));
    const pitch = Math.max(lowest, Math.min(1.5, Math.asin(o[1] / Math.hypot(...o)) + dy));
    camera.position = [Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, Math.cos(yaw) * Math.cos(pitch) * r].map((v, i) => v + camera.target[i]);
  };
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  canvas.style.touchAction = 'none';
  if (canvas.tabIndex < 0) canvas.tabIndex = 0;
  on('pointerdown', (e) => { canvas.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); });
  on('pointermove', (e) => {
    const last = fingers.get(e.pointerId);
    if (!last) return;
    const before = fingers.size === 2 && spread();
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (before) move(0, 0, before / spread());
    else if (fingers.size === 1) move((e.clientX - last[0]) * 0.006, (e.clientY - last[1]) * 0.006);
  });
  for (const type of ['pointerup', 'pointercancel']) on(type, (e) => fingers.delete(e.pointerId));
  on('wheel', (e) => { e.preventDefault(); move(0, 0, Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.001)); }, { passive: false });
  on('keydown', (e) => {
    const k = { ArrowLeft: [0.08, 0], ArrowRight: [-0.08, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.1] }[e.key];
    if (k) { e.preventDefault(); move(...k); }
  });
  return () => stop.abort();
}
