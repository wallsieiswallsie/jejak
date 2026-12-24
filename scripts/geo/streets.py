"""Menyiapkan peta jalan luring untuk perjalanan contoh di Bandung. Dijalankan manual saat pengembangan.

Sumber: Overture Maps, tema transportation, base dan buildings. Hanya baris yang seluruh sumbernya
OpenStreetMap yang dipakai, di bawah ODbL 1.0. Data dibaca lewat statistik kolom bbox, jadi hanya
kelompok baris di sekitar Bandung yang diunduh dari penyimpanan publik Overture.

Pakai:
  python3 -I scripts/geo/streets.py unduh FOLDER          mengunduh cuplikan ke FOLDER
  python3 -I scripts/geo/streets.py susun FOLDER KELUARAN menulis modul JavaScript
Butuh pyarrow dan shapely. Rilis Overture disimpan kurang lebih 60 hari, jadi ganti RELEASE dengan
rilis yang masih tersedia saat membangun ulang. Lihat docs/linimasa-bumi.md.
"""

import base64
import collections
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlparse

import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq
from pyarrow import fs
from shapely import wkb
from shapely.geometry import box
from shapely.ops import linemerge

RELEASE = '2026-12-16.0'
WEST, SOUTH, EAST, NORTH = 107.574, -6.938, 107.638, -6.896
UNIT = 2e-6  # derajat, sekitar 22 cm
TOLERANCE = 4.5e-6  # penyederhanaan, sekitar 50 cm
LAYERS = {
    'segment': 'transportation',
    'water': 'base',
    'land_use': 'base',
    'infrastructure': 'base',
    'building': 'buildings',
}

# Urutan ini sama dengan `lineKinds` dan `areaKinds` di src/timeline/streets.js.
LINES = ['rail', 'trunk', 'primary', 'secondary', 'tertiary', 'street', 'lane', 'service', 'walk',
         'river', 'drain']
ROADS = {
    'motorway': 'trunk', 'trunk': 'trunk', 'primary': 'primary', 'secondary': 'secondary',
    'tertiary': 'tertiary', 'residential': 'street', 'unclassified': 'street',
    'living_street': 'lane', 'service': 'service', 'pedestrian': 'walk',
}
AREAS = ['park', 'water', 'railway', 'platform', 'landmark']
GREEN = {'park', 'garden', 'grass', 'meadow', 'pitch', 'cemetery'}
# Bangunan umum yang mudah dikenali. Toko dan hotel sengaja tidak ikut.
LANDMARKS = {
    'w257227462': 'Stasiun Bandung Selatan',
    'w257227459': 'Stasiun Bandung Utara',
    'w166968558': 'Gedung Merdeka',
    'w157838266': 'Masjid Raya Bandung',
    'r20104779': 'Balai Kota Bandung',
    'w100261689': 'Gedung Pakuan',
    'w32388795': 'Bank Indonesia',
    'w166968561': 'Gedung Keuangan Negara',
    'w418955040': 'Pasar Baru',
    'w634270768': 'Gedung Sate',
}


def storage():
    options = dict(anonymous=True, region='us-west-2', connect_timeout=15, request_timeout=30)
    proxy = urlparse(os.environ.get('HTTPS_PROXY', ''))
    if proxy.hostname:
        options['proxy_options'] = {'scheme': 'http', 'host': proxy.hostname, 'port': proxy.port}
        if proxy.username:
            options['proxy_options'] |= {'username': proxy.username, 'password': proxy.password}
    return fs.S3FileSystem(**options)


def download(folder):
    folder.mkdir(parents=True, exist_ok=True)
    s3 = storage()

    def scan(path):
        file = pq.ParquetFile(path, filesystem=s3)
        meta = file.metadata
        names = [meta.schema.column(i).path for i in range(meta.num_columns)]
        at = {k: names.index('bbox.' + k) for k in ('xmin', 'xmax', 'ymin', 'ymax')}
        groups = []
        for g in range(meta.num_row_groups):
            s = {k: meta.row_group(g).column(i).statistics for k, i in at.items()}
            if (s['xmin'].min <= EAST and s['xmax'].max >= WEST
                    and s['ymin'].min <= NORTH and s['ymax'].max >= SOUTH):
                groups.append(g)
        if not groups:
            return None
        table = file.read_row_groups(groups)
        bbox = table['bbox'].combine_chunks()
        side = lambda k: pc.struct_field(bbox, k)
        return table.filter(pc.and_(
            pc.and_(pc.less_equal(side('xmin'), EAST), pc.greater_equal(side('xmax'), WEST)),
            pc.and_(pc.less_equal(side('ymin'), NORTH), pc.greater_equal(side('ymax'), SOUTH))))

    for layer, theme in LAYERS.items():
        base = f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={layer}/'
        files = [f.path for f in s3.get_file_info(fs.FileSelector(base)) if f.is_file]
        with ThreadPoolExecutor(16) as pool:
            tables = [t for t in pool.map(scan, files) if t is not None and len(t)]
        pq.write_table(pa.concat_tables(tables), folder / f'{layer}.parquet')
        print(layer, sum(map(len, tables)))


def rows(folder, layer):
    for row in pq.read_table(folder / f'{layer}.parquet').to_pylist():
        # Beberapa ruas memakai sumber lain. Peta ini hanya mengutip OpenStreetMap.
        if all(s['dataset'] == 'OpenStreetMap' for s in row['sources']):
            row['name'] = (row['names'] or {}).get('primary') or ''
            row['osm'] = row['sources'][0]['record_id'].split('@')[0]
            yield row


def build(folder, target):
    frame = box(WEST, SOUTH, EAST, NORTH)
    lines, areas, dates = collections.defaultdict(list), [], []
    count = 0

    def keep(row):
        dates.extend(s['update_time'][:10] for s in row['sources'] if s['update_time'])
        return wkb.loads(row['geometry']).intersection(frame)

    for row in rows(folder, 'segment'):
        if row['subtype'] == 'rail':
            flags = row['rail_flags'] or []
            if flags and all('is_disused' in f['values'] for f in flags):
                continue
            kind = 'rail'
        elif row['subtype'] == 'road':
            kind = ROADS.get(row['class'])
            if not kind and row['class'] == 'footway' and row['name']:
                kind = 'walk'
        else:
            kind = None
        if kind:
            lines[kind, row['name']].append(keep(row))
            count += 1
    for row in rows(folder, 'water'):
        shape = wkb.loads(row['geometry'])
        if shape.geom_type.endswith('Polygon'):
            if row['class'] != 'swimming_pool':
                areas.append(('water', row['name'], keep(row)))
        elif shape.geom_type.endswith('LineString'):
            kind = 'river' if row['class'] in ('river', 'canal', 'stream') else 'drain'
            lines[kind, row['name'] if kind == 'river' else ''].append(keep(row))
        count += 1
    for row in rows(folder, 'land_use'):
        kind = 'park' if row['class'] in GREEN else 'railway' if row['class'] == 'railway' else None
        if kind:
            name = row['name'] if row['class'] == 'park' else ''
            areas.append((kind, name, keep(row)))
            count += 1
    for row in rows(folder, 'infrastructure'):
        tags = dict(row['source_tags'] or [])
        if row['class'] == 'platform' and tags.get('railway') == 'platform':
            areas.append(('platform', '', keep(row)))
            count += 1
    for row in rows(folder, 'building'):
        if row['osm'] in LANDMARKS:
            areas.append(('landmark', LANDMARKS[row['osm']], keep(row)))
            count += 1

    names, bytes_out, points, features = [''], bytearray(), 0, 0
    index = {'': 0}

    def number(value):
        while value > 127:
            bytes_out.append(value & 127 | 128)
            value >>= 7
        bytes_out.append(value)

    def put(kind, name, coords):
        nonlocal points, features
        spots = [(round((x - WEST) / UNIT), round((y - SOUTH) / UNIT)) for x, y, *_ in coords]
        spots = [p for i, p in enumerate(spots) if not i or p != spots[i - 1]]
        if len(spots) < 2:
            return
        if name not in index:
            index[name] = len(names)
            names.append(name)
        number(kind)
        number(index[name])
        number(len(spots))
        last = (0, 0)
        for spot in spots:
            for a, b in zip(spot, last):
                d = a - b
                number(d * 2 if d >= 0 else -d * 2 - 1)
            last = spot
        points += len(spots)
        features += 1

    order = {k: i for i, k in enumerate(LINES)}
    for (kind, name), shapes in sorted(lines.items(), key=lambda e: (order[e[0][0]], e[0][1])):
        parts = [g for s in shapes for g in getattr(s, 'geoms', [s]) if g.geom_type == 'LineString' and not g.is_empty]
        merged = linemerge(parts) if len(parts) > 1 else parts[0] if parts else None
        if merged is None:
            continue
        for line in getattr(merged, 'geoms', [merged]):
            put(order[kind], name, line.simplify(TOLERANCE).coords)
    number(127)  # pemisah garis dan bidang
    for kind, name, shape in sorted(areas, key=lambda a: (AREAS.index(a[0]), -a[2].area)):
        for part in getattr(shape, 'geoms', [shape]):
            if part.geom_type != 'Polygon' or part.area < 4e-9:
                continue
            put(AREAS.index(kind), name, part.exterior.simplify(TOLERANCE).coords)

    info = {
        'release': RELEASE,
        'updated': max(dates),
        'bounds': [SOUTH, WEST, NORTH, EAST],
        'unit': UNIT,
        'names': names,
    }
    text = ',\n'.join(f'  {k}: {json.dumps(v, ensure_ascii=False)}' for k, v in info.items())
    target.write_text(
        '// Dibuat oleh scripts/geo/streets.py. Jangan disunting manual.\n'
        '// © OpenStreetMap contributors, ODbL 1.0 (https://www.openstreetmap.org/copyright),\n'
        '// disalurkan oleh Overture Maps Foundation. Basis data turunan ini juga berlisensi ODbL 1.0.\n'
        'export default {\n' + text + f",\n  data: '{base64.b64encode(bytes_out).decode()}',\n}};\n",
        encoding='utf-8')
    print(f'{count} fitur sumber, {features} garis dan bidang, {points} titik,'
          f' {len(bytes_out)} byte, berkas {target.stat().st_size} byte, OSM sampai {max(dates)}')


command, folder = sys.argv[1], Path(sys.argv[2])
if command == 'unduh':
    download(folder)
else:
    build(folder, Path(sys.argv[3]))
