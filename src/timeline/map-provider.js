// Titik sambung untuk peta daring. Build mandiri tidak mendaftarkan apa pun, jadi preview.html
// tidak memuat kode penyedia. Build server mengisinya lewat src/timeline/online/index.js.
let provider = null;
export const provideMap = (next) => {
  provider = next;
};
export const mapProvider = () => provider;
