"""Menyiapkan aset bumi dari data domain publik. Dijalankan manual saat pengembangan.

Masukan (folder sumber):
  NE1_LR_LC.tif            Natural Earth I, 10m, tutupan lahan tanpa bayangan
  ne_10m_land.shp          Natural Earth daratan 1:10m
  ne_10m_minor_islands.shp Natural Earth pulau kecil 1:10m
  ne_10m_lakes.shp         Natural Earth danau 1:10m
  terrarium/X-Y.png        ubin elevasi Terrarium zoom 4 (Mapzen/AWS Open Data)

Pakai: python3 -I scripts/geo/prepare.py FOLDER_SUMBER src/assets/earth
Butuh numpy, pillow, scipy dan pyshp. Lihat docs/linimasa-bumi.md untuk alamat unduhan.
"""

import base64
import math
import sys
from pathlib import Path

import numpy as np
import shapefile
from PIL import Image, ImageDraw
from scipy import ndimage as nd

Image.MAX_IMAGE_PIXELS = None
source, target = Path(sys.argv[1]), Path(sys.argv[2])
target.mkdir(parents=True, exist_ok=True)
W, H = 4096, 2048


def rings(name):
    for shape in shapefile.Reader(str(source / name)).shapes():
        ends = list(shape.parts[1:]) + [len(shape.points)]
        for a, b in zip(shape.parts, ends):
            yield np.asarray(shape.points[a:b], dtype=np.float64)


def area(ring):
    x, y = ring[:, 0], ring[:, 1]
    return 0.5 * np.sum(x[:-1] * y[1:] - x[1:] * y[:-1])


def rasterize(names, scale, smallest=0):
    """Shapefile memakai cincin luar searah jarum jam dan lubang berlawanan arah."""
    image = Image.new('L', (W * scale, H * scale), 0)
    draw = ImageDraw.Draw(image)
    items = [(r, area(r)) for n in names for r in rings(n) if len(r) > 3]
    items = [it for it in items if abs(it[1]) >= smallest]
    for ring, a in sorted(items, key=lambda it: -abs(it[1])):
        points = [((x + 180) / 360 * W * scale, (90 - y) / 180 * H * scale) for x, y in ring]
        draw.polygon(points, fill=0 if a > 0 else 255)
    return np.asarray(image)


def wrap(fn, data, pad, *args, **kw):
    wide = np.concatenate([data[:, -pad:], data, data[:, :pad]], axis=1)
    return fn(wide, *args, **kw)[:, pad:-pad]


def blur(data, sigma):
    return wrap(nd.gaussian_filter, data, int(sigma * 4) + 1, sigma)


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


# Jarak bertanda ke pantai, dihitung pada empat kali resolusi agar pulau kecil tetap halus.
S = 3
land = rasterize(['ne_10m_land.shp', 'ne_10m_minor_islands.shp'], S)
lakes = rasterize(['ne_10m_lakes.shp'], S, 0.12)
ground = (land > 0) & (lakes == 0)
ground[int((90 + 89.2) / 180 * H * S):] = True  # Kutub selatan tertutup es.


def signed(mask):
    inside = wrap(nd.distance_transform_edt, mask, 200)
    outside = wrap(nd.distance_transform_edt, ~mask, 200)
    return (inside - outside).astype(np.float32) / S


sdf = signed(ground).reshape(H, S, W, S).mean(axis=(1, 3))
mask = np.clip(sdf + 0.5, 0, 1)
RANGE = 12  # piksel di kedua sisi garis pantai
coast = np.clip(sdf / RANGE * 0.5 + 0.5, 0, 1)

# Elevasi Web Mercator ke equirectangular.
z = 16 * 256
merc = np.zeros((z, z), np.float32)
for x in range(16):
    for y in range(16):
        t = np.asarray(Image.open(source / 'terrarium' / f'{x}-{y}.png').convert('RGB')).astype(np.float32)
        merc[y * 256 : y * 256 + 256, x * 256 : x * 256 + 256] = (
            t[..., 0] * 256 + t[..., 1] + t[..., 2] / 256 - 32768
        )
lat = (90 - (np.arange(H) + 0.5) / H * 180) * math.pi / 180
limit = math.radians(85.0)
row = (0.5 - np.log(np.tan(math.pi / 4 + np.clip(lat, -limit, limit) / 2)) / (2 * math.pi)) * z
cols = (np.arange(W) + 0.5) / W * z - 0.5
elevation = nd.map_coordinates(
    merc, np.meshgrid(row - 0.5, cols, indexing='ij'), order=1, mode='nearest'
)
height = np.sqrt(np.clip(elevation, 0, 6500) / 6500) * mask
depth = np.sqrt(np.clip(-elevation, 0, 7000) / 7000)

cover = Image.open(source / 'NE1_LR_LC.tif').convert('RGB').resize((W, H), Image.LANCZOS)
rgb = np.asarray(cover).astype(np.float32) / 255
# Isi warna laut di dekat pantai dengan warna daratan terdekat agar tepi tidak kebiruan.
inner = sdf > 1.5
iy, ix = nd.distance_transform_edt(~inner, return_distances=False, return_indices=True)
rgb = rgb[iy, ix]
r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
light = rgb.mean(-1)

# Kelas tutupan dari warna Natural Earth: hutan kehijauan, gurun kemerahan, es kebiruan.
weights = {
    'ice': 1.6 * smoothstep(0.0, 0.05, b - r) * smoothstep(0.72, 0.88, light),
    'forest': 1.25 * smoothstep(0.03, 0.12, g - r) * smoothstep(0.93, 0.74, light),
    'desert': 1.1 * smoothstep(0.015, 0.085, r - g),
    'grass': smoothstep(0.05, 0.17, np.minimum(r, g) - b) * smoothstep(0.06, -0.01, r - g),
    'tundra': np.full_like(r, 0.16),
}
altitude = np.clip(elevation, 0, None)
weights['rock'] = 0.7 * smoothstep(2300, 4200, altitude) * (1 - np.clip(weights['ice'], 0, 1))
palette = {
    'ice': (236, 241, 240),
    'forest': (58, 84, 30),
    'desert': (205, 164, 104),
    'grass': (126, 150, 46),
    'tundra': (136, 138, 92),
    'rock': (142, 124, 96),
}
total = sum(weights.values())
shade = np.clip((light - blur(light, 24)) * 2.2, -0.22, 0.22)[..., None]
color = sum((w / total)[..., None] * np.array(palette[k], np.float32) for k, w in weights.items())
color = color * (1 + shade)
far = smoothstep(-10, -28, sdf)[..., None]
color = color * (1 - far) + np.array((104, 122, 50), np.float32) * far

forest = np.clip(weights['forest'] / total + 0.3 * weights['grass'] / total, 0, 1) * mask

# Relief: 128 adalah permukaan laut, daratan ke atas dan dasar laut ke bawah.
polar = smoothstep(82, 86, -np.degrees(lat))[:, None]
relief = np.where(sdf > 0, 0.5 + height * 0.5, 0.5 - depth * 0.5)
relief = relief * (1 - polar) + 0.83 * polar


def save(name, data, size, quality):
    image = Image.fromarray(np.clip(data, 0, 255).astype(np.uint8))
    if size != image.size:
        image = image.resize(size, Image.LANCZOS)
    path = target / name
    image.save(path, 'WEBP', quality=quality, method=6)
    print(name, size, path.stat().st_size)


save('land-color.webp', color, (4096, 2048), 66)
save('coast.webp', coast * 255, (4096, 2048), 82)
save('relief.webp', relief * 255, (2048, 1024), 84)
save('forest.webp', forest * 255, (1024, 512), 80)


# Garis pantai vektor untuk tampilan sekitar dan mode 2D: delta zigzag varint pada 0,01 derajat.
def simplify(points, tolerance):
    keep = np.zeros(len(points), bool)
    keep[[0, -1]] = True
    stack = [(0, len(points) - 1)]
    while stack:
        a, b = stack.pop()
        if b - a < 2:
            continue
        p, q = points[a], points[b]
        d = q - p
        length = math.hypot(*d)
        rel = points[a + 1 : b] - p
        dist = np.hypot(*rel.T) if length == 0 else np.abs(d[0] * rel[:, 1] - d[1] * rel[:, 0]) / length
        i = int(dist.argmax())
        if dist[i] > tolerance:
            keep[a + 1 + i] = True
            stack += [(a, a + 1 + i), (a + 1 + i, b)]
    return points[keep]


out = bytearray()


def varint(n):
    n = n * 2 if n >= 0 else -n * 2 - 1
    while n > 127:
        out.append(n & 127 | 128)
        n >>= 7
    out.append(n)


count = 0
for ring in sorted(rings('ne_10m_land.shp'), key=lambda r: -abs(area(r))):
    if abs(area(ring)) < 0.0008:
        continue
    # Indonesia lebih teliti: pulau kecilnya paling sering dilihat dari dekat.
    x, y = ring.mean(axis=0)
    near = 94 < x < 142 and -12 < y < 8
    q = np.round(simplify(ring, 0.018 if near else 0.035) * 100).astype(int)
    q = q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]
    if len(q) < 4:
        continue
    count += len(q)
    varint(len(q))
    last = (0, 0)
    for x, y in q.tolist():
        varint(x - last[0])
        varint(y - last[1])
        last = (x, y)
(target / 'land.js').write_text(
    '// Natural Earth daratan 1:10m, disederhanakan. Dibuat scripts/geo/prepare.py.\n'
    + "export default '" + base64.b64encode(bytes(out)).decode() + "';\n"
)
print('land.js titik', count, 'byte', (target / 'land.js').stat().st_size)


# Awan orisinal: derau tiga dimensi pada bola, jadi tidak ada jahitan timur/barat.
def clouds(w, h, seed=7):
    rng = np.random.default_rng(seed)
    la = (0.5 - (np.arange(h) + 0.5) / h) * math.pi
    lo = ((np.arange(w) + 0.5) / w - 0.5) * 2 * math.pi
    la, lo = np.meshgrid(la, lo, indexing='ij')
    p = np.stack([np.cos(la) * np.cos(lo), np.sin(la) * 1.5, np.cos(la) * np.sin(lo)])

    def fbm(q, octaves, start):
        value, amount = 0, 0.5
        for i in range(octaves):
            cube = rng.random((32, 32, 32)).astype(np.float32)
            at = (q * start * 2**i + 16) % 32
            value = value + amount * nd.map_coordinates(cube, at, order=1, mode='grid-wrap')
            amount *= 0.55
        return value

    warp = np.stack([fbm(p, 3, 2.2) for _ in range(3)]) - 0.45
    base = fbm(p + warp * 0.75, 7, 2.4)
    region = fbm(p + 3.1, 2, 1.3)
    body = smoothstep(0.53, 0.84, base + (region - 0.36) * 0.75)
    return body**1.15


save('clouds.webp', clouds(2048, 1024) * 255, (2048, 1024), 72)
