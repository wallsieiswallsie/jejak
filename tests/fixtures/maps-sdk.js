// Pengganti Maps JavaScript API untuk tes luring. Kamera berlaku pada frame berikutnya seperti SDK
// asli, dan proyeksinya memakai rumus dokumentasi Google, bukan kode JEJAK.
(() => {
  const pixel = (lat, lng, zoom) => {
    const sin = Math.sin((lat * Math.PI) / 180);
    const size = 256 * 2 ** zoom;
    return [
      size * (0.5 + lng / 360),
      size * (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)),
    ];
  };
  window.sdk = { maps: [], moves: 0 };
  class LatLng {
    constructor(lat, lng) {
      Object.assign(this, { lat: () => lat, lng: () => lng });
    }
  }
  class Map {
    constructor(div, options) {
      Object.assign(this, { div, options, listeners: {}, overlays: [], next: null });
      this.camera = { center: options.center, zoom: options.zoom };
      this.type = 'roadmap';
      const legal = document.createElement('a');
      legal.id = 'sdkLegal';
      legal.textContent = 'Data peta uji';
      legal.href = '#ketentuan';
      legal.style.cssText = 'position:absolute;right:0;bottom:0;font-size:11px;background:#fff';
      div.style.background = '#e8f0e0';
      div.append(legal);
      sdk.maps.push(this);
    }
    addListener(name, run) {
      this.listeners[name] = run;
    }
    moveCamera(camera) {
      sdk.moves++;
      if (!this.next) requestAnimationFrame(() => this.apply());
      this.next = camera;
    }
    apply() {
      this.camera = this.next;
      this.next = null;
      for (const overlay of this.overlays) overlay.draw();
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.listeners.tilesloaded?.(), 40);
    }
    getZoom() {
      return this.camera.zoom;
    }
    setMapTypeId(type) {
      this.type = type;
    }
    where(lat, lng) {
      const { center, zoom } = this.camera;
      const [x, y] = pixel(lat, lng, zoom),
        [cx, cy] = pixel(center.lat, center.lng, zoom);
      return { x: this.div.clientWidth / 2 + x - cx, y: this.div.clientHeight / 2 + y - cy };
    }
  }
  class OverlayView {
    setMap(map) {
      this.map = map;
      map.overlays.push(this);
      this.onAdd();
      requestAnimationFrame(() => this.draw());
    }
    getProjection() {
      return { fromLatLngToContainerPixel: (at) => this.map.where(at.lat(), at.lng()) };
    }
  }
  const RenderingType = { RASTER: 'RASTER', VECTOR: 'VECTOR' };
  window.google = {
    maps: { LatLng, importLibrary: async () => ({ Map, OverlayView, RenderingType }) },
  };
  const name = new URL(document.currentScript.src).searchParams.get('callback');
  setTimeout(() => window[name](), 20);
})();
