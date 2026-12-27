import { useState } from 'react';
import { closeDialog } from '../../app/dialogs.ts';
import { mapViews } from '../views.ts';
import { layerView, mapConsent, names, routeView, type Layer } from './views.ts';

const titles = {
  lokal: 'Peta OpenStreetMap luring',
  peta: 'Peta Google',
  satelit: 'Satelit Google dengan label',
};

const modes = {
  DRIVE: 'Mobil',
  TWO_WHEELER: 'Sepeda motor',
  WALK: 'Jalan kaki',
  BICYCLE: 'Sepeda',
};

function Layers() {
  const view = layerView.useValue();
  if (!view || view.state === 'periksa') return null;
  if (view.state === 'kosong') return <small>Peta daring belum diatur di server.</small>;
  return (
    <>
      <div className="earth-layers" role="group" aria-label="Lapisan peta">
        {(Object.keys(names) as Layer[]).map((id) => (
          <button
            key={id}
            type="button"
            data-layer={id}
            aria-pressed={id === view.active}
            title={titles[id]}
            onClick={() => view.choose(id)}
          >
            {names[id]}
          </button>
        ))}
      </div>
      {view.state === 'memuat' && <small role="status">Memuat peta Google…</small>}
      {view.state === 'gagal' && (
        <>
          <small role="alert">{view.reason}</small>
          <button
            type="button"
            className="text-button"
            data-layer="ulang"
            onClick={() => view.choose('ulang')}
          >
            Coba lagi
          </button>
        </>
      )}
    </>
  );
}
function Route() {
  // Setiap permintaan dimulai dengan pilihan moda awal.
  return <RouteConsent key={routeView.useValue((view) => view?.version)} />;
}
function RouteConsent() {
  const state = routeView.useValue();
  const [mode, setMode] = useState('DRIVE');
  if (!state) return null;
  const { count, max, status, busy } = state;
  const close = () => closeDialog('routeConsent');
  return (
    <dialog
      id="routeConsent"
      className="earth-dialog"
      aria-labelledby="routeConsentTitle"
      onClose={state.cancel}
    >
      <div className="modalhead">
        <h2 id="routeConsentTitle">Perkirakan rute lewat jalan</h2>
        <button type="button" className="icon-btn" value="tutup" aria-label="Tutup" onClick={close}>
          ×
        </button>
      </div>
      {!count ? (
        <p>
          Tidak ada pasangan kunjungan yang bisa diperkirakan pada periode ini. Lintasan yang sudah
          terekam tidak diganti.
        </p>
      ) : count > max ? (
        <p>
          Periode ini berisi {count} pasangan tempat. Paling banyak {max} pasangan sekali jalan,
          jadi pilih periode yang lebih pendek dulu.
        </p>
      ) : (
        <>
          <p>
            Koordinat {count} pasangan tempat akan dikirim ke Google Routes lewat server JEJAK. Nama
            tempat, waktu, foto dan catatan tidak ikut dikirim.
          </p>
          <p>
            Hasilnya perkiraan jalan yang mungkin, bukan bukti jalan yang pernah kamu lalui. Garis
            ini hanya tampil di atas peta Google dan tidak disimpan ke arsip.
          </p>
          <label className="field">
            Moda
            <select id="routeMode" value={mode} onChange={(e) => setMode(e.currentTarget.value)}>
              {Object.entries(modes).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </>
      )}
      <p id="routeStatus" className="earth-hint" role="status">
        {status}
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn outlined" value="tutup" onClick={close}>
          Batal
        </button>
        {count > 0 && count <= max && (
          <button
            type="button"
            className="btn green"
            value="kirim"
            disabled={busy}
            onClick={() => state.send(mode)}
          >
            Kirim dan perkirakan
          </button>
        )}
      </div>
    </dialog>
  );
}
function MapConsent() {
  const close = () => closeDialog('mapConsent');
  return (
    <dialog id="mapConsent" className="earth-dialog" aria-labelledby="mapConsentTitle">
      <div className="modalhead">
        <h2 id="mapConsentTitle">Aktifkan peta Google?</h2>
        <button type="button" className="icon-btn" value="tutup" aria-label="Tutup" onClick={close}>
          ×
        </button>
      </div>
      <p>
        Peta jalan akan dimuat dari Google. Google dapat mengetahui wilayah peta yang kamu lihat,
        alamat IP dan jenis browsermu.
      </p>
      <p>
        JEJAK tidak mengirim foto, catatan, nama tempat, tanggal atau isi jurnal. Pilihan ini
        diingat di browser ini dan dapat diubah kapan saja lewat tombol Lokal.
      </p>
      <p className="earth-hint">
        <a href="https://policies.google.com/privacy" target="_blank" rel="noopener">
          Kebijakan Privasi Google
        </a>{' '}
        ·{' '}
        <a href="https://maps.google.com/help/terms_maps/" target="_blank" rel="noopener">
          Ketentuan Google Maps
        </a>
      </p>
      <div className="dialog-actions">
        <button type="button" className="btn outlined" value="tutup" onClick={close}>
          Tetap lokal
        </button>
        <button
          type="button"
          className="btn green"
          value="ya"
          onClick={() => {
            close();
            mapConsent.read()?.accept();
          }}
        >
          Aktifkan
        </button>
      </div>
    </dialog>
  );
}
function Dialogs() {
  return (
    <>
      <MapConsent />
      <Route />
    </>
  );
}
export const installMapViews = () => mapViews.publish({ Controls: Layers, Dialogs });
