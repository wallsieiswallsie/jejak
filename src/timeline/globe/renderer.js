import {
  BufferAttribute,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  NoColorSpace,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from '../../vendor/three.js';
import * as images from './assets.js';
import * as shaders from './shaders.js';
import { crown, noisePixels, plant } from './scenery.js';
import { basis, fieldOfView, globeRadius, lens } from '../geo.js';

const quality = [
  { shells: 6, trees: 700, dpr: 0.5, segments: 72 }, // darurat, untuk perangkat tanpa GPU
  { shells: 8, trees: 1400, dpr: 1, segments: 96 },
  { shells: 12, trees: 2800, dpr: 1.5, segments: 128 },
  { shells: 18, trees: 4800, dpr: 2, segments: 160 },
];
const thickness = 0.017;
const rise = 0.017;
const smooth = (a, b, x) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

async function decode(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

function pixels(image, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  canvas.width = canvas.height = 0;
  return (u, v) =>
    data[
      (Math.min(height - 1, Math.floor(v * height)) * width + (Math.floor(u * width) % width)) * 4
    ] / 255;
}

export function webglAvailable() {
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

export async function createGlobe(canvas, { level = 3, onLost, onRestored } = {}) {
  const names = Object.keys(images);
  const decoded = Object.fromEntries(
    (await Promise.all(names.map((name) => decode(images[name])))).map((im, i) => [names[i], im]),
  );
  const gl = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  });
  gl.setClearColor(new Color(0), 0);
  const scene = new Scene();
  const camera = new PerspectiveCamera(fieldOfView, 1, 0.01, 40);
  camera.matrixAutoUpdate = false;
  const max = gl.capabilities.maxTextureSize;
  const owned = new Set();
  const keep = (thing) => (owned.add(thing), thing);

  function texture(name, color = false) {
    const t = keep(new Texture(decoded[name]));
    t.colorSpace = color ? SRGBColorSpace : NoColorSpace;
    t.wrapS = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    // Perangkat lama dengan batas 2048 piksel menerima peta yang diperkecil, bukan bumi hitam.
    if (decoded[name].width > max) {
      const small = document.createElement('canvas');
      small.width = max;
      small.height = max / 2;
      small.getContext('2d').drawImage(decoded[name], 0, 0, max, max / 2);
      t.image = small;
    }
    t.needsUpdate = true;
    return t;
  }

  const noise = keep(new Texture());
  const noiseCanvas = document.createElement('canvas');
  noiseCanvas.width = noiseCanvas.height = 256;
  noiseCanvas
    .getContext('2d')
    .putImageData(new ImageData(new Uint8ClampedArray(noisePixels(256)), 256, 256), 0, 0);
  noise.image = noiseCanvas;
  noise.wrapS = noise.wrapT = RepeatWrapping;
  noise.minFilter = LinearMipmapLinearFilter;
  noise.needsUpdate = true;

  const uniforms = {
    uSun: { value: new Vector3() },
    uEye: { value: new Vector3() },
    uDetail: { value: 1 },
    uLod: { value: 0 },
    uGrain: { value: new Vector2(2, 4) },
    uGrainMix: { value: 0 },
    uTime: { value: 0 },
    uThick: { value: thickness },
    uRise: { value: rise },
    uTree: { value: 1 },
    uCloudTurn: { value: 0 },
    uCloudAlpha: { value: 1 },
    uCloudShade: { value: 1 },
    uNoise: { value: noise },
    uLand: { value: texture('landColor', true) },
    uCoast: { value: texture('coast') },
    uRelief: { value: texture('relief') },
    uForest: { value: texture('forest') },
    uClouds: { value: texture('clouds') },
  };
  const material = (shader, options) =>
    keep(new ShaderMaterial({ ...shader, uniforms, ...options }));
  const overlay = { transparent: true, depthWrite: false };
  const materials = {
    ocean: material(shaders.ocean),
    land: material(shaders.land),
    trees: material(shaders.trees),
    shade: material(shaders.shade, overlay),
    clouds: material(shaders.clouds, overlay),
    air: material(shaders.air, overlay),
  };

  const at = {
    forest: pixels(decoded.forest, 1024, 512),
    coast: pixels(decoded.coast, 2048, 1024),
    relief: pixels(decoded.relief, 1024, 512),
  };
  const lift = (h) => 1.0004 + thickness * 0.6 + h * h * rise;
  const spots = plant(
    quality.at(-1).trees,
    (u, v) => ({
      forest: at.forest(u, v),
      coast: (at.coast(u, v) - 0.5) * 24,
      height: Math.max(0, at.relief(u, v) - 0.5) * 2,
    }),
    lift,
  );

  let meshes = [];
  let geometries = [];
  let current = -1;
  function add(geometry, mat, order) {
    const mesh = new Mesh(geometry, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = order;
    meshes.push(mesh);
    if (!geometries.includes(geometry)) geometries.push(geometry);
    scene.add(mesh);
    return mesh;
  }
  function clear() {
    for (const mesh of meshes) scene.remove(mesh);
    for (const geometry of geometries) geometry.dispose();
    meshes = [];
    geometries = [];
  }

  // Menurunkan kualitas mengurangi lapisan dan vegetasi, bukan bentuk benua atau pin.
  function setLevel(next) {
    current = Math.max(0, Math.min(quality.length - 1, next));
    const q = quality[current];
    clear();
    const sphere = new SphereGeometry(1, q.segments, q.segments / 2);
    const shells = new InstancedBufferGeometry();
    shells.index = sphere.index;
    shells.attributes.position = sphere.attributes.position;
    shells.attributes.uv = sphere.attributes.uv;
    // Lapisan terluar digambar dahulu agar bagian di bawahnya gugur pada uji kedalaman.
    const levels = Float32Array.from({ length: q.shells }, (_, i) => 1 - i / (q.shells - 1));
    shells.setAttribute('level', new InstancedBufferAttribute(levels, 1));
    shells.instanceCount = q.shells;
    add(shells, materials.land, 2);
    // Laut memakai bola yang lebih halus karena siluetnya terlihat langsung.
    add(new SphereGeometry(1, 256, 128), materials.ocean, 3);
    const total = spots[0].count + spots[1].count;
    const plane = new PlaneGeometry(2, 2);
    spots.forEach((group, i) => {
      const count = Math.round((group.count * q.trees) / total);
      const spot = new InstancedBufferAttribute(group.spot, 4);
      const trait = new InstancedBufferAttribute(group.trait, 4);
      const tree = new InstancedBufferGeometry();
      const shape = crown(i === 1);
      tree.setAttribute('position', shape.position);
      tree.setAttribute('normal', shape.normal);
      const dark = new InstancedBufferGeometry();
      dark.index = plane.index;
      dark.setAttribute('position', plane.attributes.position);
      for (const g of [tree, dark]) {
        g.setAttribute('spot', spot);
        g.setAttribute('trait', trait);
        g.instanceCount = count;
      }
      add(tree, materials.trees, 1);
      add(dark, materials.shade, 4);
    });
    geometries.push(plane);
    const veil = new SphereGeometry(1.036, 96, 48);
    add(veil, materials.clouds, 5);
    add(new SphereGeometry(1.05, 96, 48), materials.air, 6);
  }
  setLevel(level);
  // Tanpa GPU, WebGL dihitung prosesor. Mulai dari detail terendah supaya halaman tetap tanggap.
  const context = gl.getContext();
  const vendor = context.getExtension('WEBGL_debug_renderer_info');
  if (
    vendor &&
    /swiftshader|llvmpipe|software|basic render/i.test(
      context.getParameter(vendor.UNMASKED_RENDERER_WEBGL),
    )
  )
    setLevel(0);

  let width = 0,
    height = 0,
    ratio = 0;
  function resize(w, h) {
    const wanted = Math.min(devicePixelRatio || 1, quality[current].dpr);
    if (w === width && h === height && wanted === ratio) return;
    [width, height, ratio] = [w, h, wanted];
    gl.setPixelRatio(ratio);
    gl.setSize(w, h, false);
  }

  const lost = (event) => {
    event.preventDefault();
    onLost?.();
  };
  const restored = () => onRestored?.();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);

  function render(view, frame, { time = 0, quiet = 0 } = {}) {
    resize(frame.width, frame.height);
    const { focal, scale, distance } = lens(view, frame);
    const { center, east, north } = basis(view);
    camera.aspect = frame.width / frame.height;
    camera.near = Math.max(0.004, (distance - 1.08) * 0.5);
    camera.far = distance + 1.2;
    // Geser proyeksi, bukan bumi, agar titik fokus berada di area yang tidak tertutup panel.
    camera.setViewOffset(
      frame.width,
      frame.height,
      frame.width / 2 - frame.x,
      frame.height / 2 - frame.y,
      frame.width,
      frame.height,
    );
    camera.updateProjectionMatrix();
    const [ex, ey, ez] = east,
      [nx, ny, nz] = north,
      [cx, cy, cz] = center;
    camera.matrix.set(
      ex,
      nx,
      cx,
      cx * distance,
      ey,
      ny,
      cy,
      cy * distance,
      ez,
      nz,
      cz,
      cz * distance,
      0,
      0,
      0,
      1,
    );
    camera.matrixWorld.copy(camera.matrix);
    camera.matrixWorldInverse.copy(camera.matrix).invert();
    uniforms.uEye.value.set(cx, cy, cz).multiplyScalar(distance);
    // Cahaya tetap datang dari kiri atas penonton.
    const k = [-0.52, 0.62, 0.62];
    uniforms.uSun.value
      .set(
        ex * k[0] + nx * k[1] + cx * k[2],
        ey * k[0] + ny * k[1] + cy * k[2],
        ez * k[0] + nz * k[1] + cz * k[2],
      )
      .normalize();

    const near = scale / Math.max(1, Math.min(520, scale)); // 1 pada skala dunia
    const zoom = Math.max(1, scale / 330);
    const shrink = zoom ** -0.72;
    uniforms.uThick.value = thickness * shrink;
    uniforms.uRise.value = rise * Math.max(0.35, shrink);
    uniforms.uTree.value = zoom ** -0.5 * (1 - 0.3 * quiet);
    uniforms.uDetail.value = Math.min(1, shrink);
    // Rumput memakai dua oktaf bersilang agar ukuran helai di layar stabil saat zoom.
    const octave = Math.log2(Math.max(scale, 60) / 300);
    const step = Math.floor(octave);
    uniforms.uGrain.value.set(2 * 2 ** step, 4 * 2 ** step);
    uniforms.uGrainMix.value = octave - step;
    uniforms.uLod.value = Math.max(0, Math.log2((2 * 256) / (300 * ratio)) + 0.35);
    uniforms.uTime.value = time;
    uniforms.uCloudTurn.value = 0.12 + ((-time * 0.00055) % 1);
    const veil = smooth(3.4, 1.35, zoom) * (1 - 0.72 * quiet);
    uniforms.uCloudAlpha.value = veil;
    uniforms.uCloudShade.value = veil * (1 - 0.4 * quiet);
    for (const mesh of meshes) if (mesh.material === materials.clouds) mesh.visible = veil > 0.01;
    gl.render(scene, camera);
    return near;
  }

  return {
    render,
    radius: globeRadius,
    get level() {
      return current;
    },
    setLevel(next) {
      if (next === current || next < 0) return;
      ratio = 0;
      setLevel(next);
    },
    info: () => ({ ...gl.info.render, ...gl.info.memory, ratio, level: current }),
    dispose() {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', restored);
      clear();
      for (const thing of owned) thing.dispose();
      gl.dispose();
      gl.forceContextLoss();
    },
  };
}
