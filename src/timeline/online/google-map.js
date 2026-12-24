import { centerFor, planeFrom, scaleOfZoom, zoomOf } from '../mercator.js';

// Satu Map dan satu elemen dipakai ulang selama halaman hidup, karena SDK tidak menyediakan cara
// menghancurkan Map. Adapter ini satu-satunya tempat {lat, lon} berubah menjadi {lat, lng}.
let shared = null;
const point = ({ lat, lon }) => ({ lat, lng: lon });

function create(library, { mapId, webgl }) {
  const box = document.createElement('div');
  box.className = 'earth-map-box';
  const { Map, OverlayView, RenderingType } = library;
  const map = new Map(box, {
    center: { lat: 0, lng: 0 },
    zoom: 3,
    ...(mapId ? { mapId } : {}),
    renderingType: webgl ? RenderingType.VECTOR : RenderingType.RASTER,
    isFractionalZoomEnabled: true,
    heading: 0,
    tilt: 0,
    headingInteractionEnabled: false,
    tiltInteractionEnabled: false,
    // JEJAK satu-satunya pengendali kamera. SDK tidak menerima gerakan apa pun.
    gestureHandling: 'none',
    keyboardShortcuts: false,
    disableDefaultUI: true,
    clickableIcons: false,
    backgroundColor: '#f2efe6',
  });
  const state = { box, map, overlay: new OverlayView(), changed: null, settled: null };
  // Lapisan ini hanya pintu ke proyeksi. draw() menandai perlu gambar, tanpa loop baru.
  state.overlay.onAdd = state.overlay.onRemove = () => {};
  state.overlay.draw = () => state.changed?.();
  state.overlay.setMap(map);
  map.addListener('tilesloaded', () => state.settled?.());
  return state;
}

export function openGoogleMap(library, { parent, mapId, webgl, type, changed, ready }) {
  shared ??= create(library, { mapId, webgl });
  const mine = shared;
  const { map, box, overlay } = mine;
  let size = { width: 0, height: 0 },
    sent = '',
    wanted = 0,
    ceiling = Infinity;
  parent.append(box);
  const observer = new ResizeObserver(([entry]) => {
    size = { width: entry.contentRect.width, height: entry.contentRect.height };
    sent = '';
    changed();
  });
  observer.observe(box);
  mine.changed = changed;
  mine.settled = () => {
    // Zoom terdalam berbeda menurut wilayah dan jenis peta. Batasnya baru dipercaya bila peta tetap
    // berhenti lebih awal beberapa saat sesudah kamera terakhir dikirim.
    const asked = sent;
    setTimeout(() => {
      if (!asked || asked !== sent || mine.changed !== changed) return;
      if (map.getZoom() < wanted - 0.02) {
        ceiling = scaleOfZoom(map.getZoom());
        changed();
      }
    }, 400);
    ready();
  };
  const measure = ({ lat, lon }) => {
    const projection = overlay.getProjection();
    return projection?.fromLatLngToContainerPixel(new google.maps.LatLng(lat, lon)) ?? null;
  };

  return {
    measure,
    // Proyeksi peta yang sedang tampil, atau null sebelum siap.
    plane: (view) => (size.width ? planeFrom(measure, view) : null),
    // Piksel per radian terbesar yang masih dilayani penyedia di wilayah ini.
    get ceiling() {
      return ceiling;
    },
    move(view, k, frame) {
      if (!size.width) return;
      const center = centerFor(view, k, frame.x, frame.y, size.width, size.height);
      const zoom = Math.max(0, zoomOf(k));
      const key = [center.lat.toFixed(8), center.lon.toFixed(8), zoom.toFixed(5)].join();
      if (key === sent) return;
      sent = key;
      wanted = zoom;
      map.moveCamera({ center: point(center), zoom, heading: 0, tilt: 0 });
    },
    setType(next) {
      ceiling = Infinity;
      sent = '';
      map.setMapTypeId(next === 'satelit' ? 'hybrid' : 'roadmap');
    },
    // Kotak galat dan dialog SDK (penagihan mati, kuota) tidak selalu memicu gm_authFailure.
    broken: () => !!box.querySelector('.gm-err-container, .dismissButton'),
    close() {
      observer.disconnect();
      if (mine.changed === changed) mine.changed = mine.settled = null;
      box.remove();
    },
    type,
  };
}
export const forgetGoogleMap = () => {
  shared = null;
};
