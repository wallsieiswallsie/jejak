// Shader orisinal JEJAK. Seluruh perhitungan warna memakai ruang linear.
const common = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uEye;
uniform float uDetail; // 1 saat bumi utuh, menuju 0 saat mendekat
uniform float uLod;
uniform vec2 uGrain;
uniform float uGrainMix;
uniform sampler2D uNoise;

vec2 mapUv(vec3 p) {
  return vec2(atan(-p.z, p.x) / 6.28318530718 + 0.5, asin(clamp(p.y, -1.0, 1.0)) / 3.14159265359 + 0.5);
}
// Proyeksi kubus: derau tidak memadat di kutub dan tidak punya jahitan bujur.
vec2 faceUv(vec3 p) {
  vec3 a = abs(p);
  if (a.x >= a.y && a.x >= a.z) return p.yz / a.x + vec2(p.x > 0.0 ? 0.0 : 3.7, 0.0);
  if (a.y >= a.z) return p.zx / a.y + vec2(1.3, p.y > 0.0 ? 0.6 : 4.1);
  return p.xy / a.z + vec2(2.6, p.z > 0.0 ? 1.9 : 5.3);
}
vec4 grain(vec2 f) {
  return mix(textureLod(uNoise, f * uGrain.x, uLod), textureLod(uNoise, f * uGrain.y, uLod), uGrainMix);
}
`;

const sphereVertex = /* glsl */ `
varying vec3 vP;
varying vec2 vUv;
void main() {
  vP = normalize(position);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
}`;

export const ocean = {
  vertexShader: sphereVertex,
  fragmentShader:
    common +
    /* glsl */ `
uniform sampler2D uCoast;
uniform sampler2D uRelief;
uniform sampler2D uClouds;
uniform float uCloudTurn;
uniform float uCloudShade;
uniform float uTime;
varying vec3 vP;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vP);
  vec3 view = normalize(uEye - n);
  float shore = (texture2D(uCoast, vUv).r - 0.5) * 24.0; // piksel ke pantai, negatif di laut
  float depth = clamp((0.5 - texture2D(uRelief, vUv).r) * 2.0, 0.0, 1.0);
  vec2 f = faceUv(n);
  vec4 g = grain(f + vec2(uTime * 0.0006, 0.0));
  vec4 broad = textureLod(uNoise, f * 0.33, 2.0);

  vec3 deep = vec3(0.006, 0.033, 0.088);
  vec3 mid = vec3(0.012, 0.098, 0.19);
  vec3 shelf = vec3(0.045, 0.27, 0.31);
  vec3 c = mix(shelf, mid, smoothstep(0.08, 0.42, depth));
  c = mix(c, deep, smoothstep(0.45, 0.95, depth));
  c *= 0.82 + 0.36 * broad.g;
  float edge = smoothstep(-5.0, -0.3, shore);
  c = mix(c, vec3(0.085, 0.36, 0.37), edge * 0.5);
  c = mix(c, vec3(0.62, 0.74, 0.68), smoothstep(-1.5, -0.2, shore + (g.g - 0.5) * 1.1) * 0.55);

  // Bayangan daratan jatuh ke arah berlawanan dari cahaya.
  vec3 flatSun = uSun - n * dot(uSun, n);
  vec2 to = mapUv(normalize(n + flatSun * 0.014 * uDetail));
  float shadow = smoothstep(-0.6, 1.4, (textureLod(uCoast, to, 0.0).r - 0.5) * 24.0);
  c *= 1.0 - 0.55 * shadow;

  vec3 bump = normalize(n + (vec3(g.b, g.g, g.b) - 0.5) * 0.10);
  float day = dot(n, uSun);
  float light = 0.22 + 0.95 * smoothstep(-0.45, 1.0, day);
  c *= light;
  vec3 h = normalize(uSun + view);
  float gloss = pow(max(dot(bump, h), 0.0), 26.0) * 0.16 + pow(max(dot(bump, h), 0.0), 220.0) * 0.12;
  c += vec3(0.75, 0.88, 1.0) * gloss * (1.0 - shadow * 0.8);
  // Pantulan langit di tepi bola memberi volume tanpa kilap plastik.
  float rim = pow(1.0 - max(dot(n, view), 0.0), 3.2);
  c += vec3(0.20, 0.38, 0.52) * rim * (0.10 + 0.65 * smoothstep(-0.3, 0.9, day));

  vec2 cuv = mapUv(normalize(n + flatSun * 0.035));
  cuv.x += uCloudTurn;
  c *= 1.0 - 0.42 * textureLod(uClouds, cuv, 2.0).r * uCloudShade;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};

// Daratan digambar sebagai lapisan tipis bertumpuk. Tepi lapisan menyusut mengikuti jarak ke
// pantai sehingga terbentuk tebing membulat, dan derau tinggi rumput membentuk siluet halus.
export const land = {
  vertexShader:
    common +
    /* glsl */ `
attribute float level;
uniform sampler2D uRelief;
uniform float uThick;
uniform float uRise;
varying vec3 vP;
varying vec2 vUv;
varying float vLevel;
void main() {
  vP = normalize(position);
  vUv = uv;
  vLevel = level;
  float up = max(textureLod(uRelief, uv, 1.0).r - 0.5, 0.0) * 2.0;
  float r = 1.0004 + uThick * level + up * up * uRise;
  gl_Position = projectionMatrix * viewMatrix * vec4(vP * r, 1.0);
}`,
  fragmentShader:
    common +
    /* glsl */ `
uniform sampler2D uLand;
uniform sampler2D uCoast;
uniform sampler2D uRelief;
uniform sampler2D uForest;
uniform sampler2D uClouds;
uniform float uCloudTurn;
uniform float uCloudShade;
varying vec3 vP;
varying vec2 vUv;
varying float vLevel;
void main() {
  float shore = (texture2D(uCoast, vUv).r - 0.5) * 24.0;
  if (shore < -0.1) discard;
  vec3 n = normalize(vP);
  vec2 f = faceUv(n);
  vec4 g = grain(f);
  vec3 base = texture2D(uLand, vUv).rgb;
  float lush = smoothstep(0.0, 0.10, base.g - base.r * 0.82);
  float frost = smoothstep(0.55, 0.8, base.b);

  // Badan tanah mengisi 55% tebal lapisan, sisanya rumput dengan tinggi berbeda.
  float bank = 0.56;
  float bevel = 1.9 * vLevel * vLevel * (0.65 + 0.7 * g.g);
  if (shore < bevel) discard;
  float clump = g.g * 0.6 + g.b * 0.4;
  float blade = bank + (1.0 - bank) * mix(0.10, clamp(g.r * 0.85 + clump * 0.55 - 0.18, 0.0, 1.0), lush);
  if (vLevel > blade) discard;

  float grow = clamp((vLevel - bank) / (1.0 - bank), 0.0, 1.0);
  vec3 soil = mix(vec3(0.16, 0.10, 0.045), vec3(0.42, 0.33, 0.19), 0.35 + 0.65 * vLevel);
  float turf = smoothstep(0.30, 0.62, vLevel + (g.b - 0.5) * 0.35);
  vec3 c = mix(soil, base, max(turf, frost));
  // Rumput lebih terang di ujung, lebih gelap di sela rumpun.
  c *= mix(1.0, 0.50 + 1.20 * grow, lush * turf);
  c *= 0.72 + 0.56 * clump;
  c = mix(c, c * vec3(1.22, 1.10, 0.62), lush * smoothstep(0.52, 0.9, g.b) * 0.55);
  float dune = (1.0 - lush) * (1.0 - frost);
  c *= 1.0 + dune * (g.g - 0.5) * 0.35;
  c *= 1.0 - 0.22 * texture2D(uForest, vUv).r * uDetail;
  // Pasir terang menandai pantai pada lapisan bawah.
  c = mix(c, vec3(0.60, 0.50, 0.31), (1.0 - smoothstep(0.2, 2.2, shore)) * (1.0 - frost) * 0.45 * (1.0 - 0.5 * lush));

  vec2 e = vec2(1.0 / 2048.0, 1.0 / 1024.0);
  float hx = texture2D(uRelief, vUv + vec2(e.x, 0.0)).r - texture2D(uRelief, vUv - vec2(e.x, 0.0)).r;
  float hy = texture2D(uRelief, vUv + vec2(0.0, e.y)).r - texture2D(uRelief, vUv - vec2(0.0, e.y)).r;
  vec3 east = normalize(vec3(-n.z, 0.0, n.x) * -1.0 + 1e-5);
  vec3 north = cross(n, east);
  float slope = 5.5;
  vec3 m = normalize(n - (east * hx + north * hy) * slope + (g.gbr - 0.5) * 0.42 * (0.35 + 0.65 * lush));
  float day = dot(m, uSun);
  float light = 0.20 + 1.18 * smoothstep(-0.42, 1.0, day);
  c *= light * mix(0.62, 1.0, smoothstep(0.0, 0.5, vLevel));
  c = mix(c, base * (0.34 + 0.72 * smoothstep(-0.5, 0.9, day)), frost * 0.6);
  c += vec3(0.055, 0.075, 0.095) * base * (0.5 + 0.5 * n.y);

  vec3 flatSun = uSun - n * dot(uSun, n);
  vec2 cuv = mapUv(normalize(n + flatSun * 0.030));
  cuv.x += uCloudTurn;
  c *= 1.0 - 0.38 * textureLod(uClouds, cuv, 2.0).r * uCloudShade;
  vec3 view = normalize(uEye - n);
  c += vec3(0.16, 0.24, 0.22) * pow(1.0 - max(dot(n, view), 0.0), 4.0) * smoothstep(-0.2, 0.9, dot(n, uSun)) * 0.5;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};

export const trees = {
  vertexShader:
    common +
    /* glsl */ `
attribute vec4 spot;  // arah permukaan dan jari-jari permukaan
attribute vec4 trait; // ukuran, putaran, warna, awal muncul
uniform float uTree;
varying vec3 vN;
varying vec3 vLocal;
varying float vTone;
varying float vHeight;
varying float vSeed;
void main() {
  vec3 up = spot.xyz;
  float facing = dot(up, normalize(uEye));
  float size = trait.x * uTree;
  if (facing < 0.02 || size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 side = normalize(cross(abs(up.y) > 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 1.0, 0.0), up));
  vec3 front = cross(up, side);
  float s = sin(trait.y), k = cos(trait.y);
  vec3 a = side * k + front * s, b = front * k - side * s;
  vec3 at = up * spot.w + (a * position.x + up * position.y + b * position.z) * size;
  vN = normalize(a * normal.x + up * normal.y + b * normal.z);
  vLocal = position;
  vTone = trait.z;
  vHeight = position.y;
  vSeed = trait.y;
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`,
  fragmentShader:
    common +
    /* glsl */ `
varying vec3 vN;
varying vec3 vLocal;
varying float vTone;
varying float vHeight;
varying float vSeed;
void main() {
  vec3 l = vLocal * 0.13 + vSeed;
  float lod = max(uLod - 0.6, 0.0);
  vec4 g = textureLod(uNoise, l.xy + l.z, lod) * 0.5 + textureLod(uNoise, l.zy - l.x * 0.7, lod) * 0.5;
  float leaf = g.r;
  vec3 n = normalize(vN + (g.grb - 0.5) * 1.5);
  vec3 dark = mix(vec3(0.022, 0.062, 0.010), vec3(0.022, 0.060, 0.028), vTone);
  vec3 light = mix(vec3(0.285, 0.420, 0.055), vec3(0.150, 0.290, 0.105), vTone);
  float day = smoothstep(-0.45, 1.0, dot(n, uSun));
  float open = clamp(vHeight * 0.75 + 0.22, 0.0, 1.0);
  vec3 c = mix(dark, light, clamp(day * open * (0.30 + 1.6 * leaf), 0.0, 1.0));
  c *= 0.50 + 1.02 * day;
  c += vec3(0.010, 0.016, 0.014) * open;
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`,
};

export const shade = {
  vertexShader:
    common +
    /* glsl */ `
attribute vec4 spot;
attribute vec4 trait;
uniform float uTree;
uniform float uThick;
varying vec2 vAt;
varying float vFade;
void main() {
  vec3 up = spot.xyz;
  float size = trait.x * uTree;
  float facing = dot(up, normalize(uEye));
  if (facing < 0.05 || size <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 away = normalize(up * dot(uSun, up) - uSun + 1e-4);
  vec3 across = cross(up, away);
  vec3 at = up * (spot.w + uThick * 0.34) + (away * (position.x * 1.75 + 0.75) + across * position.y * 1.15) * size;
  vAt = position.xy;
  vFade = smoothstep(-0.25, 0.35, dot(up, uSun));
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
}`,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
varying float vFade;
void main() {
  float a = 1.0 - smoothstep(0.15, 1.0, length(vAt));
  gl_FragColor = vec4(0.004, 0.012, 0.006, a * 0.42 * vFade);
}`,
};

export const clouds = {
  vertexShader: sphereVertex,
  fragmentShader:
    common +
    /* glsl */ `
uniform sampler2D uClouds;
uniform float uCloudTurn;
uniform float uCloudAlpha;
varying vec3 vP;
varying vec2 vUv;
void main() {
  vec3 n = normalize(vP);
  vec2 at = vUv + vec2(uCloudTurn, 0.0);
  float d = texture2D(uClouds, at).r;
  vec3 flatSun = uSun - n * dot(uSun, n);
  vec2 to = mapUv(normalize(n + flatSun * 0.020));
  to.x += uCloudTurn;
  float lit = clamp(0.70 + (d - textureLod(uClouds, to, 1.0).r) * 0.9, 0.0, 1.0);
  float day = smoothstep(-0.40, 0.9, dot(n, uSun));
  vec3 c = mix(vec3(0.36, 0.43, 0.50), vec3(0.98, 0.98, 0.96), lit) * (0.30 + 0.78 * day);
  float edge = smoothstep(0.10, 0.34, dot(n, normalize(uEye - n)));
  gl_FragColor = vec4(c, d * 0.80 * uCloudAlpha * edge);
  #include <colorspace_fragment>
}`,
};

export const air = {
  vertexShader: sphereVertex,
  fragmentShader: /* glsl */ `
uniform vec3 uEye;
uniform vec3 uSun;
varying vec3 vP;
varying vec2 vUv;
void main() {
  // Jarak terdekat garis pandang ke pusat bumi menentukan tebal rim.
  vec3 ray = normalize(vP * 1.05 - uEye);
  float near = length(cross(uEye, ray));
  float a = smoothstep(1.032, 1.0, near) * smoothstep(0.965, 1.004, near);
  float day = smoothstep(-0.6, 0.9, dot(normalize(vP), uSun));
  gl_FragColor = vec4(vec3(0.60, 0.76, 0.84), a * 0.42 * day);
  #include <colorspace_fragment>
}`,
};
