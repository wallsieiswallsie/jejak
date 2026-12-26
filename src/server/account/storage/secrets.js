import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

// Format JEJAK_TOKEN_KEYS: "v2:<base64 32 byte>,v1:<base64 32 byte>".
// Kunci pertama dipakai menulis. Sisanya hanya membuka token lama selama rotasi.
export function keyring(value) {
  const keys = new Map();
  for (const part of value.split(',')) {
    const [version, encoded, ...rest] = part.trim().split(':');
    const key = Buffer.from(encoded ?? '', 'base64');
    if (!/^[a-z0-9]{1,20}$/.test(version) || rest.length || key.length !== 32 || keys.has(version))
      throw new Error('Periksa JEJAK_TOKEN_KEYS.');
    keys.set(version, key);
  }
  const [current] = keys.keys();
  return {
    current,
    // context mengikat ciphertext ke baris pemiliknya, jadi token tidak dapat ditukar antarakun.
    seal(text, context) {
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', keys.get(current), iv);
      cipher.setAAD(Buffer.from(context));
      const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
      return {
        value: Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url'),
        version: current,
      };
    },
    open(value, version, context) {
      const key = keys.get(version);
      if (!key) throw new Error('Kunci token tidak tersedia.');
      const bytes = Buffer.from(value, 'base64url');
      const decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
      decipher.setAAD(Buffer.from(context));
      decipher.setAuthTag(bytes.subarray(12, 28));
      return decipher.update(bytes.subarray(28), undefined, 'utf8') + decipher.final('utf8');
    },
  };
}
