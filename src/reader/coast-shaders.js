// GLSL for the shore. State textures live in the shore frame, see coast-waves.js.
const head = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
`;

const frame = `
uniform vec4 span;    // sea edge, top edge, width, length of the simulated strip
uniform vec4 axes;    // origin of the shore frame in the photograph, landward direction
vec2 toShore(vec2 photo) {
  vec2 p = photo - axes.xy;
  return vec2(dot(p, axes.zw), dot(p, vec2(-axes.w, axes.z)));
}
vec2 toPhoto(vec2 shore) {
  return axes.xy + shore.x * axes.zw + shore.y * vec2(-axes.w, axes.z);
}
vec2 toStrip(vec2 shore) { return (shore - span.xy) / span.zw; }
`;

// Ripples and light are drawn a little past the photograph, so no ray is missing at its edge.
const margin = `
const vec2 mapSize = vec2(704., 1360.);
vec2 toMap(vec2 photo) { return (photo + 32.) / mapSize; }
`;

// A narrow band of wind with streaks inside. It passes and leaves the water calm.
const wind = `
uniform vec3 gust;
float breezeAt(sampler2D pattern, vec2 at) {
  vec2 away = (at - gust.xy) / vec2(190., 270.);
  float streak = textureLod(pattern, (at - gust.xy * .6) / vec2(420., 230.), 2.).b;
  return gust.z * exp(-dot(away, away)) * smoothstep(.2, .75, streak);
}
`;

const hashes = `
vec2 hash2(vec2 p) {
  uvec2 q = uvec2(ivec2(p)) * uvec2(1597334673u, 3812015801u);
  uint n = (q.x ^ q.y) * 1597334673u;
  n ^= n >> 15;
  uvec2 r = n * uvec2(1597334673u, 3812015801u);
  return vec2(r >> 8) / 16777216.;
}
float value(vec2 p, vec2 wrap) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 j = i + 1.;
  if (wrap.x > 0.) { i = mod(i, wrap); j = mod(j, wrap); }
  return mix(mix(hash2(i).x, hash2(vec2(j.x, i.y)).x, f.x),
             mix(hash2(vec2(i.x, j.y)).x, hash2(j).x, f.x), f.y) * 2. - 1.;
}
`;

// A single triangle that covers the target.
export const screenVertex = `#version 300 es
out vec2 uv;
void main() {
  vec2 corner = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = corner;
  gl_Position = vec4(corner * 2. - 1., 0., 1.);
}`;

// Tileable details, drawn once: wide lace, fine lace, soft noise, bubbles.
export const patternFragment = `${head}${hashes}
in vec2 uv;
out vec4 color;
// Distance to the nearest border between two cells. Zero on the film between bubbles.
float border(vec2 p, float n) {
  p *= n;
  vec2 cell = floor(p), f = p - cell, nearest = vec2(0.), away = vec2(0.);
  float best = 9.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y), r = g + .12 + .76 * hash2(mod(cell + g, n) + n) - f;
    float d = dot(r, r);
    if (d < best) { best = d; nearest = r; away = g; }
  }
  best = 9.;
  for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
    vec2 g = away + vec2(x, y), r = g + .12 + .76 * hash2(mod(cell + g, n) + n) - f;
    if (dot(r - nearest, r - nearest) > 1e-4)
      best = min(best, dot(.5 * (r + nearest), normalize(r - nearest)));
  }
  return best;
}
float cloud(vec2 p, float n) {
  float sum = 0., size = .5;
  for (int i = 0; i < 4; i++) { sum += size * value(p * n, vec2(n)); size *= .5; n *= 2.; }
  return sum;
}
void main() {
  vec2 warp = vec2(cloud(uv, 5.), cloud(uv + .37, 5.));
  vec2 fine = vec2(cloud(uv + .61, 17.), cloud(uv + .19, 17.));
  vec2 p = uv + .055 * warp + .012 * fine;
  float wide = border(p, 9.), mid = border(p + .31, 21.), small = border(uv + .02 * warp, 47.);
  float tiny = border(uv + .006 * fine, 96.);
  color = vec4(1. - min(1., wide * 2.1), 1. - min(1., mid * 2.1),
               .5 + .62 * cloud(uv + .77, 6.), .6 * (1. - small * 1.6) + .4 * (1. - tiny * 1.6));
}`;

// Still water over a sand bed with bars, cusps and low roughness. One crest is already inbound.
export const bedFragment = `${head}${frame}${hashes}
in vec2 uv;
out vec4 state;
uniform float gravity;
void main() {
  vec2 p = span.xy + uv * span.zw;
  vec2 none = vec2(0.);
  // Large bends, then beach cusps that are strongest at the waterline.
  float x = p.x + 40. * value(vec2(.3, p.y / 330.), none) + 17. * value(vec2(4.7, p.y / 118.), none)
          + 5. * value(p / vec2(90., 47.) + 9., none);
  float bed = x < 0. ? -33. * (1. - exp(x / 290.)) : .114 * x + .00016 * x * x;
  bed += smoothstep(-30., -190., x) * 2.6 * value(p / vec2(150., 230.) + 31., none);
  // Shallow rills steer the water that drains back.
  float beach = smoothstep(-70., 10., x);
  bed += beach * (.36 * value(p / vec2(120., 27.) + 57., none) + .2 * value(p / vec2(34., 13.) + 3., none));
  bed += 60. * smoothstep(140., 184., p.x);
  float depth = max(0., -bed);
  float crest = exp(-pow((p.x + 300. + .05 * p.y + 16. * value(vec2(p.y / 210., 8.), none)) / 74., 2.));
  float rise = depth > 2. ? 5.4 * crest * smoothstep(2., 12., depth) : 0.;
  state = vec4(depth + rise, (depth + rise) * rise * sqrt(gravity / max(depth, 1.)) * .9, 0., bed);
}`;

// Shallow-water equations: finite volumes, limited linear reconstruction, HLL fluxes and
// hydrostatic reconstruction, so a sea at rest stays at rest over any bed and depth stays >= 0.
export const flowFragment = `${head}${frame}
out vec4 state;
uniform sampler2D now, start;
uniform float gravity, dt, cell, time;
uniform int stage;
uniform vec4 waves[4];
uniform vec2 bends[4];

vec4 load(sampler2D source, ivec2 p) {
  return texelFetch(source, clamp(p, ivec2(0), textureSize(source, 0) - 1), 0);
}
// Depth, both velocities, surface level. Velocity fades out in films too thin to resolve.
vec4 primitive(vec4 q) {
  float h2 = q.x * q.x;
  vec2 v = 2. * q.x * q.yz / (h2 + max(h2, .0064));
  return vec4(q.x, v, q.x + q.w);
}
vec4 limited(vec4 a, vec4 b, vec4 c) {
  vec4 l = 1.35 * (b - a), r = 1.35 * (c - b), m = .5 * (c - a);
  vec4 same = step(0., l * r) * step(0., l * m);
  return same * sign(m) * min(abs(m), min(abs(l), abs(r))) * .5;
}
vec3 flux(vec4 l, vec4 r, out float hl, out float hr) {
  float bed = max(l.w - l.x, r.w - r.x);
  hl = max(0., l.w - bed); hr = max(0., r.w - bed);
  float cl = sqrt(gravity * hl), cr = sqrt(gravity * hr);
  float sl = min(0., min(l.y - cl, r.y - cr)), sr = max(0., max(l.y + cl, r.y + cr));
  if (sr - sl < 1e-4) return vec3(0.);
  vec2 ql = vec2(hl, hl * l.y), qr = vec2(hr, hr * r.y);
  vec2 fl = vec2(ql.y, ql.y * l.y + .5 * gravity * hl * hl);
  vec2 fr = vec2(qr.y, qr.y * r.y + .5 * gravity * hr * hr);
  vec2 f = (sr * fl - sl * fr + sl * sr * (qr - ql)) / (sr - sl);
  return vec3(f, f.x * (f.x > 0. ? l.z : r.z));
}
// Rate of change along one axis. Inputs hold (depth, along, across, level).
vec3 change(vec4 a, vec4 b, vec4 c, vec4 d, vec4 e) {
  vec4 sb = limited(a, b, c), sc = limited(b, c, d), sd = limited(c, d, e);
  // Reconstructed depth must stay positive on both faces.
  if (b.x < abs(sb.x)) sb = vec4(0.);
  if (c.x < abs(sc.x) || c.x < .05) sc = vec4(0.);
  if (d.x < abs(sd.x)) sd = vec4(0.);
  vec4 west = c - sc, east = c + sc;
  float hl, hr;
  vec3 out1 = flux(east, d - sd, hl, hr);
  out1.y += .5 * gravity * (east.x * east.x - hl * hl);
  vec3 in1 = flux(b + sb, west, hl, hr);
  in1.y += .5 * gravity * (west.x * west.x - hr * hr);
  vec3 rate = in1 - out1;
  rate.y += .5 * gravity * (west.x + east.x) * ((west.w - west.x) - (east.w - east.x));
  return rate / cell;
}
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  vec4 q = load(now, p), c = primitive(q);
  vec4 w1 = primitive(load(now, p - ivec2(1, 0))), w2 = primitive(load(now, p - ivec2(2, 0)));
  vec4 e1 = primitive(load(now, p + ivec2(1, 0))), e2 = primitive(load(now, p + ivec2(2, 0)));
  vec4 s1 = primitive(load(now, p - ivec2(0, 1))), s2 = primitive(load(now, p - ivec2(0, 2)));
  vec4 n1 = primitive(load(now, p + ivec2(0, 1))), n2 = primitive(load(now, p + ivec2(0, 2)));
  vec3 rate = change(w2, w1, c, e1, e2)
            + change(s2.xzyw, s1.xzyw, c.xzyw, n1.xzyw, n2.xzyw).xzy;
  vec3 next = q.xyz + dt * rate;
  if (stage == 1) {
    // Second half of Heun's method, then friction, seepage and the open sea.
    next = .5 * (load(start, p).xyz + next);
    next.x = max(0., next.x);
    vec2 v = primitive(vec4(next, q.w)).yz;
    float speed = length(v);
    v /= 1. + dt * (.0135 * speed / max(next.x, .12) + .02);
    v *= min(1., 330. / max(speed, 1.));
    // Sand above the mean level drinks the last film.
    next.x = max(0., next.x - dt * .16 * smoothstep(-.4, 1.6, q.w));
    vec2 at = span.xy + gl_FragCoord.xy * cell;
    float zone = 1. - smoothstep(0., 92., at.x - span.x);
    if (zone > 0.) {
      float depth = max(1., -q.w), celerity = sqrt(gravity * depth), rise = 0., drive = 0.;
      for (int i = 0; i < 4; i++) {
        float lag = (at.x - span.x + waves[i].w * at.y) / celerity;
        lag += .5 * sin(at.y / bends[i].y * 6.2832 + bends[i].x) + .2 * sin(at.y / bends[i].y * 15.1 + 2. * bends[i].x);
        float t = (time - waves[i].x - lag) / waves[i].z * 2.4;
        // A steep crest between two shallow troughs carries no net water.
        float bell = exp(-t * t);
        rise += waves[i].y * (bell - .32 * exp(-t * t * .1024))
              * (1. + .38 * sin(at.y / bends[i].y * 3.9 - bends[i].x));
      }
      drive = rise * celerity / depth;
      float ease = zone * zone * min(1., dt * 9.);
      next.x = mix(next.x, depth + rise, ease);
      v = mix(v, vec2(drive, 0.), ease);
    }
    next.yz = next.x > .004 ? v * next.x : vec2(0.);
  }
  next.x = max(0., next.x);
  if (!(next.x < 200.)) next = vec3(max(0., -q.w), 0., 0.);
  state = vec4(next, q.w);
}`;

// Filterable copy for drawing: depth, surface level, velocity.
export const surfaceFragment = `${head}
out vec4 surface;
uniform sampler2D now;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy), last = textureSize(now, 0) - 1;
  vec4 q = texelFetch(now, p, 0);
  vec2 v = q.x > .03 ? q.yz / q.x : vec2(0.);
  float level = q.x + q.w;
  if (q.x < .06) {
    // Continue the surface of wet neighbours under dry sand, which keeps the edge flat.
    vec2 sum = vec2(0.);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec4 n = texelFetch(now, clamp(p + ivec2(x, y), ivec2(0), last), 0);
      if (n.x >= .06) sum += vec2(min(n.x + n.w, level), 1.);
    }
    if (sum.y > 0.) level = sum.x / sum.y;
  }
  surface = vec4(q.x, level, v);
}`;

// Foam born from breaking, foam adrift, moisture kept by the sand. Two staggered sets of
// offsets carry the lace with the current and restart before it is stretched too far.
export const foamFragment = `${head}${frame}
in vec2 uv;
layout(location = 0) out vec4 matter;
layout(location = 1) out vec4 drift;
uniform sampler2D surface, before, carried, pattern;
uniform float dt, cell, time, drying, begin;
uniform vec2 renew;
void main() {
  vec2 at = span.xy + uv * span.zw;
  if (begin > .5) {
    float line = at.x - 34. - 30. * (texture(pattern, vec2(.3, at.y / 700.)).b - .5);
    matter = vec4(0., 0., 1. - smoothstep(-10., 26., line), 0.);
    drift = vec4(0.);
    return;
  }
  vec4 here = texture(surface, uv);
  vec2 texel = cell / span.zw, dx = vec2(texel.x, 0.), dy = vec2(0., texel.y);
  vec4 e = texture(surface, uv + dx), w = texture(surface, uv - dx);
  vec4 n = texture(surface, uv + dy), s = texture(surface, uv - dy);
  vec2 v = here.zw * smoothstep(.02, .5, here.x);
  // Midpoint backtrace.
  vec2 mid = uv - .5 * dt * v / span.zw;
  vec2 u = texture(surface, mid).zw * smoothstep(.02, .5, here.x);
  vec2 source = uv - dt * u / span.zw;
  vec4 old = texture(before, source);

  float converge = -(e.z - w.z + n.w - s.w) / (2. * cell);
  vec2 slope = vec2(e.y - w.y, n.y - s.y) / (2. * cell);
  float speed = length(v);
  float patchy = texture(pattern, (at - .35 * vec2(time * 40., 0.)) / 260.).b;
  // Energy is lost where the flow collides on a steep front that is deep enough to roll.
  float steep = smoothstep(.09, .34, length(slope)) * smoothstep(12., 50., speed);
  float breaking = smoothstep(.55, 3.4, converge) * max(steep, .55 * smoothstep(2., 5., converge));
  breaking *= smoothstep(.12, 1.3, here.x) * (.35 + 1.1 * smoothstep(.22, .7, patchy));
  // Light turbulence when backwash meets the next wave.
  float churn = smoothstep(.35, 1.8, converge) * smoothstep(.2, 1., here.x) * .3;

  float fresh = old.r, loose = old.g;
  fresh += dt * (17. * breaking) * (1. - fresh);
  float spill = fresh * (1. - exp(-dt / .85));
  fresh -= spill;
  loose += spill * .74 + dt * churn * (1. - loose);
  float thin = 1. - smoothstep(.1, 1.6, here.x);
  loose *= exp(-dt / mix(2.7, 2., thin) * (1.35 - .7 * patchy));
  loose = max(0., loose - dt * .012);

  // Moisture stays where it is. Coarse patches dry sooner.
  float wet = texture(before, uv).b;
  float grain = texture(pattern, at / 190.).b;
  wet = max(wet - dt / drying * (.65 + .8 * grain), smoothstep(.05, .34, here.x));
  matter = vec4(clamp(fresh, 0., 1.), clamp(loose, 0., 1.), clamp(wet, 0., 1.), speed);
  vec4 moved = texture(carried, source) + dt * u.xyxy;
  drift = moved * vec4(renew.xx, renew.yy);
}`;

// Short waves: slope of all of them, then of those long enough to focus sunlight.
export const rippleFragment = `${head}${frame}${margin}${wind}
in vec2 uv;
out vec4 ripple;
uniform sampler2D surface, pattern;
uniform float time;
uniform vec4 sines[22];
uniform vec2 sizes[22];
void main() {
  vec2 photo = uv * mapSize - 32., at = toShore(photo);
  if (at.x > 150.) { ripple = vec4(0.); return; }
  vec4 water = texture(surface, toStrip(at));
  float breeze = breezeAt(pattern, at);
  float calm = smoothstep(.4, 15., water.x);
  // The orbital motion of the swell carries short waves with it.
  vec2 p = at - .32 * water.zw;
  vec2 slope = vec2(0.), broad = vec2(0.);
  for (int i = 0; i < 22; i++) {
    float phase = dot(sines[i].xy, p) - sines[i].z * time + sines[i].w;
    float size = sizes[i].x * (1. + 1.9 * breeze * sizes[i].y);
    slope += size * sines[i].xy * cos(phase);
    if (i == 14) broad = slope;
  }
  ripple = vec4(slope, broad) * calm;
}`;

// Light refracted by the surface lands on the bed. Bright lines appear where rays crowd together.
export const causticVertex = `${head}${frame}${margin}
uniform sampler2D surface, ripple;
uniform float cell;
uniform ivec2 grid;
out vec2 origin;
void main() {
  vec2 photo = vec2(gl_VertexID % grid.x, gl_VertexID / grid.x) * 4. - 32.;
  vec2 st = toStrip(toShore(photo));
  vec4 water = textureLod(surface, st, 0.);
  vec2 texel = 1.5 * cell / span.zw;
  vec2 swell = vec2(textureLod(surface, st + vec2(texel.x, 0.), 0.).y - textureLod(surface, st - vec2(texel.x, 0.), 0.).y,
                    textureLod(surface, st + vec2(0., texel.y), 0.).y - textureLod(surface, st - vec2(0., texel.y), 0.).y) / (3. * cell);
  vec2 slope = .1 * clamp(swell, -.2, .2) + 1.12 * textureLod(ripple, toMap(photo), 0.).zw;
  slope = slope.x * axes.zw + slope.y * vec2(-axes.w, axes.z);
  origin = photo;
  vec2 landing = photo - slope * min(water.x, 26.) * 8.6;
  gl_Position = vec4(toMap(landing) * 2. - 1., 0., 1.);
}`;
export const causticFragment = `${head}
in vec2 origin;
out vec4 light;
uniform vec2 pixel;
void main() {
  vec2 a = dFdx(origin), b = dFdy(origin);
  light = vec4(min(9., abs(a.x * b.y - a.y * b.x) / (pixel.x * pixel.y)));
}`;

// Everything the camera sees, premultiplied over the untouched photograph.
export const coastFragment = `${head}${frame}${margin}${wind}
in vec2 uv;
out vec4 color;
uniform sampler2D sand, surface, matter, carried, ripple, caustic, pattern;
uniform float cell, time;
uniform vec2 phase;

// Cubic B-spline from four filtered reads. Hides the cells of the simulation.
vec4 smoothRead(sampler2D source, vec2 st) {
  vec2 size = vec2(textureSize(source, 0)), p = st * size - .5, i = floor(p), f = p - i;
  vec2 g = 1. - f, w0 = g * g * g / 6., w3 = f * f * f / 6.;
  vec2 w1 = 2. / 3. - .5 * f * f * (2. - f), w2 = 1. - w0 - w1 - w3;
  vec2 a = w0 + w1, b = w2 + w3;
  vec2 lo = (i - .5 + w1 / a) / size, hi = (i + 1.5 + w3 / b) / size;
  return a.y * (a.x * textureLod(source, lo, 0.) + b.x * textureLod(source, vec2(hi.x, lo.y), 0.))
       + b.y * (a.x * textureLod(source, vec2(lo.x, hi.y), 0.) + b.x * textureLod(source, hi, 0.));
}

// Lace that opens into holes, strings and flecks as its density falls.
float lace(vec2 p, float density, float soft) {
  vec4 wide = texture(pattern, p / 300.), near = texture(pattern, p.yx / 171. + .37);
  float web = .56 * wide.r + .3 * near.r * near.r + .14 * near.g + .42 * (near.b - .5);
  float edge = 1.02 - 1.02 * density;
  return smoothstep(edge - soft, edge + soft, web);
}
float carriedLace(vec2 at, vec4 offset, float density, float soft) {
  if (density < .015) return 0.;
  return phase.x * lace(at - offset.xy, density, soft)
       + phase.y * lace(at - offset.zw + 137., density, soft);
}

const vec3 wetSand = vec3(.40, .245, .10);

void main() {
  vec2 photo = vec2(uv.x, 1. - uv.y) * vec2(640., 1296.);
  vec2 at = toShore(photo), st = toStrip(at);
  color = vec4(0.);
  if (at.x > 176.) return;

  vec4 water = smoothRead(surface, st);
  vec4 stuff = smoothRead(matter, st);
  vec4 grain = texture(pattern, at / 88.);
  float coarse = texture(pattern, at / 236. + .2).b;

  // Grains and low ridges, too small for the solver, part the thin edge of the water.
  float rough = .34 * (coarse - .5) + .2 * (grain.b - .5) + .1 * (grain.a - .5);
  float depth = water.x - max(0., .1 + rough) * exp(-water.x * .8);
  float cover = smoothstep(.0, .13, depth);
  depth = max(0., depth);

  float moist = smoothstep(.02, 1., stuff.b + .5 * (coarse - .5) * (1. - stuff.b));
  vec4 wet = vec4(wetSand, 1.) * (.33 * moist);
  // Freshly drained sand mirrors a little sky.
  float gloss = smoothstep(.82, 1., stuff.b) * .055;
  wet.rgb += gloss * vec3(.74, .87, .95);
  color = wet;
  vec4 offset = texture(carried, st);
  float foamed = clamp(stuff.r + stuff.g, 0., 1.);
  if (cover <= 0. && foamed < .015) return;

  vec2 map = toMap(photo);
  vec4 small = texture(ripple, map);
  float breeze = breezeAt(pattern, at);
  vec2 texel = 1.2 * cell / span.zw;
  vec2 swell = vec2(smoothRead(surface, st + vec2(texel.x, 0.)).y - smoothRead(surface, st - vec2(texel.x, 0.)).y,
                    smoothRead(surface, st + vec2(0., texel.y)).y - smoothRead(surface, st - vec2(0., texel.y)).y) / (2.4 * cell);
  float body = smoothstep(.15, 3., depth);
  swell *= body;
  vec2 slope = swell * .8 + small.xy;
  // Capillary detail, visible only through glints.
  vec2 micro = (vec2(texture(pattern, (at - vec2(17., 6.) * time) / 61.).b,
                     texture(pattern, (at.yx - vec2(-9., 14.) * time) / 53.).b) - .5) * (.05 + .16 * breeze) * body;
  vec2 tilt = slope.x * axes.zw + slope.y * vec2(-axes.w, axes.z);
  vec2 tiny = micro.x * axes.zw + micro.y * vec2(-axes.w, axes.z);

  // Snell's law for a camera overhead: a quarter of the slope, never more than a few pixels.
  vec2 bend = -tilt * depth * .9;
  bend *= min(1., 7. / max(length(bend), .001));
  vec3 floorColor = texture(sand, (photo + bend) / vec2(640., 1296.)).rgb;
  // Submerged sand is as dark as the wet sand beside it, so the edge has no outline.
  floorColor = mix(floorColor, wetSand, .33);
  floorColor *= floorColor;

  vec2 near = 1. / mapSize;
  float focus = .25 * (texture(caustic, map + near).r + texture(caustic, map - near).r
    + texture(caustic, map + vec2(near.x, -near.y)).r + texture(caustic, map - vec2(near.x, -near.y)).r);
  focus = focus / (1. + .16 * focus) * 1.13;
  float sunlit = smoothstep(.8, 9., depth);
  // Dense foam overhead shades the bed.
  vec2 fall = vec2(.27, .43) * min(depth, 14.) * .8;
  fall = vec2(dot(fall, axes.zw), dot(fall, vec2(-axes.w, axes.z)));
  float shade = carriedLace(at - fall, offset, foamed * .92, .24) * smoothstep(.3, 3., depth);
  float light = mix(1., .42 + .6 * focus, sunlit * (1. - .55 * smoothstep(12., 34., depth)));
  light *= 1. - .3 * shade;

  // Beer-Lambert on the way down and up, plus light scattered back by the water itself.
  vec3 through = exp(-vec3(.105, .017, .0165) * depth);
  vec3 scatter = vec3(.004, .205, .25) * (1. - exp(-.058 * depth));
  float facing = dot(tilt, vec2(-.52, -.86));
  vec3 waterColor = floorColor * light * through + scatter * (1. + 2.6 * clamp(facing, -.3, .3));

  vec3 normal = normalize(vec3(-tilt - tiny, 1.));
  float fresnel = .02 + .98 * pow(1. - normal.z, 5.);
  vec3 sky = mix(vec3(.45, .67, .86), vec3(.93, .95, .93), clamp(.5 - 2.2 * facing, 0., 1.));
  waterColor = mix(waterColor, sky, fresnel + .035 * body * smoothstep(-.02, .22, -facing));
  vec3 halfway = normalize(vec3(-.2, -.33, 2.));
  float glint = pow(max(0., dot(normal, halfway)), 900.) * (.1 + .5 * breeze);
  waterColor += vec3(1., .93, .8) * glint * body;

  // Three foams: the dense roller, the lace adrift, and the flecks left behind.
  float dense = smoothstep(.12, .85, stuff.r);
  float roller = carriedLace(at, offset, .3 * dense + .72 * stuff.r, .2);
  float net = carriedLace(at, offset, .08 + .62 * foamed, .1) * smoothstep(.02, .14, foamed);
  float bubble = texture(pattern, (at - offset.xy) / 74.).a;
  float foam = clamp(max(roller, net * (.62 + .38 * dense)), 0., 1.);
  foam *= smoothstep(.18, .62, bubble + .75 * foamed);
  float relief = carriedLace(at - vec2(1.5, .2), offset, .08 + .62 * foamed, .16) * smoothstep(.02, .14, foamed) - net;
  vec3 foamColor = vec3(.95, .96, .94) * (.86 + .22 * bubble) - .08 * max(0., relief);
  foamColor = mix(foamColor * vec3(.93, .985, .98), foamColor, dense);
  float veil = .16 * smoothstep(.05, .7, foamed) * cover;
  waterColor = mix(waterColor, vec3(.62, .78, .76), veil);
  float solid = foam * mix(.8, .95, dense) * mix(.72, 1., cover);

  waterColor = sqrt(max(waterColor, 0.));
  color = mix(wet, vec4(waterColor, 1.), cover);
  color = mix(color, vec4(sqrt(foamColor), 1.), solid);
}`;
