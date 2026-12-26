const number = (value, digits) =>
  value.toLocaleString('id-ID', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

// Kuota dan pemakaian memakai satuan desimal: 1 GB adalah 1.000.000.000 byte.
export function decimalBytes(value) {
  if (value >= 1e9) return number(value / 1e9, value < 1e11 ? 2 : 1) + ' GB';
  if (value >= 1e6) return number(value / 1e6, 1) + ' MB';
  if (value >= 1e3) return number(value / 1e3, 0) + ' kB';
  return number(value, 0) + ' byte';
}

export const mebibytes = (value) => number(value / 1024 / 1024, 2) + ' MiB';
