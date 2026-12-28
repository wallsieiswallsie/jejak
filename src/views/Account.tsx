import { useRef } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod/mini';
import { gate, profile, type AccountActions, type Gate } from '../account/gate.ts';
import {
  confirmMigration,
  downloadSource,
  leaveMigration,
  migration,
  openMigrated,
  selectSource,
} from '../account/migration.ts';
import { useProfileName } from '../account/profile.ts';
import { focus } from '../app/dialogs.ts';
import { ModalHead } from '../shared/Modal.tsx';

const credentials = z.object({
  email: z.string().check(z.trim(), z.minLength(1)),
  password: z.string().check(z.minLength(15), z.maxLength(128)),
});

function SignIn({ actions, view }: { actions: AccountActions; view: Gate }) {
  const { registering, locked, step, busy } = view;
  const { register, handleSubmit, resetField } = useForm({
    defaultValues: { email: '', password: '' },
  });
  const submit = handleSubmit(async (fields) => {
    if (gate.read().busy) return;
    const input = credentials.safeParse(fields);
    if (!input.success) return focus('accountEmail');
    gate.patch({ busy: true });
    resetField('password');
    try {
      await actions.authenticate(input.data, registering);
    } finally {
      gate.patch({ busy: false });
      if (gate.read().step === 'form') focus('accountEmail');
    }
  });
  return (
    <form id="accountForm" hidden={step !== 'form'} inert={busy} onSubmit={submit}>
      <label className="field">
        Email
        <input
          id="accountEmail"
          type="email"
          required
          autoComplete="username"
          {...register('email')}
        />
      </label>
      <label className="field">
        Kata sandi
        <input
          id="accountPassword"
          type="password"
          minLength={15}
          maxLength={128}
          required
          autoComplete={registering ? 'new-password' : 'current-password'}
          {...register('password')}
        />
      </label>
      <p>Gunakan 15–128 karakter.</p>
      <button id="accountSubmit" className="btn green full">
        {registering ? 'Daftar' : 'Masuk'}
      </button>
      <button
        id="accountToggle"
        hidden={locked}
        onClick={() => {
          if (registering) actions.loginForm();
          else gate.patch({ registering: true, title: 'Buat akun JEJAK', message: '' });
        }}
        type="button"
        className="text-button"
      >
        {registering ? 'Sudah punya akun? Masuk' : 'Buat akun baru'}
      </button>
    </form>
  );
}

function FirstJournal({ actions, view }: { actions: AccountActions; view: Gate }) {
  const { register, handleSubmit, setFocus } = useForm({
    defaultValues: { name: 'Jurnal saya' },
  });
  return (
    <form
      id="firstJournal"
      hidden={view.step !== 'first'}
      onSubmit={handleSubmit(({ name }) => {
        if (name.trim()) actions.createFirst(name.trim());
        else setFocus('name');
      })}
    >
      <label className="field">
        Nama jurnal
        <input id="firstName" maxLength={90} required {...register('name')} />
      </label>
      <button className="btn green full">Buat jurnal kosong</button>
      <button
        id="startDemo"
        onClick={() => void actions.startDemo()}
        type="button"
        className="btn outlined full"
      >
        Gunakan contoh Bandung
      </button>
      <button
        id="startMigration"
        type="button"
        className="btn outlined full"
        hidden={!view.canMigrate}
        onClick={actions.startMigration}
      >
        Salin arsip lama ke akun
      </button>
    </form>
  );
}

function StorageChoice({ actions, view }: { actions: AccountActions; view: Gate }) {
  return (
    <section id="storageChoice" hidden={view.step !== 'storage'}>
      <p>
        Pilih tempat menyimpan foto aslimu. Keduanya dapat dipakai bersama dan diubah nanti lewat
        Akun saya, Penyimpanan.
      </p>
      <button
        id="chooseDrive"
        className="choice-card"
        hidden={!view.drive}
        onClick={actions.chooseDrive}
      >
        <strong>Google Drive saya</strong>
        <small>Gratis. Berkas ada di folder JEJAK pada Drive milikmu.</small>
      </button>
      <button
        id="chooseCloud"
        className="choice-card"
        hidden={!view.cloud}
        onClick={actions.chooseCloud}
      >
        <strong>JEJAK Cloud</strong>
        <small>Paket Plus atau Premium. Tidak memerlukan akun Google.</small>
      </button>
      <button id="chooseLater" className="text-button" onClick={actions.chooseLater}>
        Pilih nanti, mulai menulis dahulu
      </button>
    </section>
  );
}

function Migration({ hidden }: { hidden: boolean }) {
  const view = migration.useValue();
  const file = useRef<HTMLInputElement>(null);
  return (
    <section id="migrationPanel" hidden={hidden} inert={view.busy}>
      <p id="migrationTarget">{view.target}</p>
      <div id="migrationSources" hidden={view.settled}>
        <p id="migrationOrigin">{view.origin}</p>
        <button
          id="chooseMigration"
          className="btn outlined full"
          onClick={() => file.current?.click()}
        >
          Pilih cadangan JSON versi 2, 3, 4 atau 5
        </button>
        <input
          type="file"
          id="migrationFile"
          ref={file}
          accept=".json,application/json"
          hidden
          onChange={(e) => {
            const [selected] = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            if (selected) void selectSource(selected);
          }}
        />
      </div>
      <div id="migrationReview" hidden={!view.review}>
        <h3 id="migrationSource">{view.source}</h3>
        <p id="migrationSummary">{view.summary}</p>
        <button id="migrationDownload" className="text-button" onClick={downloadSource}>
          Unduh cadangan sumber
        </button>
        <p>
          Foto asli beserta metadata, sampul dan stiker akan disimpan secara privat di akun ini.
          Sumber tetap utuh. Batas 64 MiB per kiriman dan 10 MiB per gambar.
        </p>
        <button
          id="migrationConfirm"
          className="btn green full"
          disabled={view.blocked}
          onClick={() => void confirmMigration()}
        >
          {view.retry || 'Konfirmasi dan salin ke akun'}
        </button>
      </div>
      <button
        id="migrationBack"
        className="btn outlined full"
        hidden={view.done}
        onClick={leaveMigration}
      >
        {view.settled ? 'Muat ulang akun' : 'Kembali'}
      </button>
      <button
        id="migrationOpen"
        hidden={!view.done}
        className="btn green full"
        onClick={openMigrated}
      >
        Buka arsip akun
      </button>
    </section>
  );
}

function ProfileForm({ actions, name }: { actions: AccountActions; name: string }) {
  const { message, busy } = profile.useValue();
  // Nama yang dirapikan server menggantikan isian sesudah tersimpan.
  const { register, handleSubmit } = useForm({ values: { name } });
  return (
    <form
      id="profileForm"
      inert={busy}
      onSubmit={handleSubmit((fields) => actions.updateProfile(fields.name))}
    >
      <label className="field">
        Nama tampilan
        <input
          id="profileName"
          required
          maxLength={100}
          autoComplete="nickname"
          {...register('name')}
        />
      </label>
      <button
        type="button"
        className="btn outlined full"
        id="profileStorage"
        onClick={actions.openStorage}
      >
        Penyimpanan dan paket
      </button>
      <p role="status" id="profileMessage">
        {message}
      </p>
      <div className="dialog-actions">
        <button
          type="button"
          className="btn outlined"
          id="logout"
          onClick={() => void actions.logout()}
        >
          Keluar
        </button>
        <button className="btn green">Simpan profil</button>
      </div>
    </form>
  );
}

export function Account({ actions }: { actions: AccountActions }) {
  const view = gate.useValue();
  const { opened } = profile.useValue();
  const name = useProfileName();
  return (
    <>
      <dialog
        id="accountGate"
        className="folder-dialog"
        aria-labelledby="accountTitle"
        onCancel={(e) => e.preventDefault()}
      >
        <div className="eyebrow">JEJAK · LIFE ARCHIVE</div>
        <h2 id="accountTitle">{view.title}</h2>
        <p id="accountMessage" role="status">
          {view.message}
        </p>
        <SignIn key={view.form} actions={actions} view={view} />
        <FirstJournal actions={actions} view={view} />
        <StorageChoice actions={actions} view={view} />
        <Migration hidden={view.step !== 'migration'} />
        <div className="dialog-actions" inert={view.busy}>
          <button
            id="accountRetry"
            onClick={() => void actions.check()}
            hidden={view.step !== 'error'}
            className="btn green"
          >
            Coba lagi
          </button>
          <button
            id="gateLogout"
            onClick={() => void actions.logout()}
            hidden={!view.canLogout}
            className="btn outlined"
          >
            Keluar
          </button>
          <button
            id="discardSession"
            onClick={actions.discard}
            hidden={!(view.locked && view.step === 'form')}
            className="btn outlined"
          >
            Tinggalkan pekerjaan tab ini
          </button>
        </div>
      </dialog>
      <dialog id="profileDialog" className="folder-dialog" aria-labelledby="profileTitle">
        <ModalHead id="profileTitle" label="Tutup akun">
          Akun saya
        </ModalHead>
        <ProfileForm key={opened} actions={actions} name={name} />
      </dialog>
    </>
  );
}
