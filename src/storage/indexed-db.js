const name = 'jejak-life-archive-v1';
const version = 1;
const archive = 'archive';
const key = 'current';

function result(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readCurrent(db) {
  return result(db.transaction(archive, 'readonly').objectStore(archive).get(key));
}

// Never run browserStore's initializer on an account origin. Abort creation
// even if the database disappeared after enumeration or the API is unavailable.
export async function readExistingArchive(factory = indexedDB) {
  if (factory.databases && !(await factory.databases()).some((entry) => entry.name === name))
    return;
  const request = factory.open(name);
  let missing = false;
  request.onupgradeneeded = () => {
    missing = true;
    request.transaction.abort();
  };
  let db;
  try {
    db = await result(request);
    if (db.version !== version || !db.objectStoreNames.contains(archive))
      throw new Error('Skema arsip tidak dikenal.');
    return await readCurrent(db);
  } catch (error) {
    if (!missing) throw error;
  } finally {
    db?.close();
  }
}

export function browserStore() {
  let db;
  return {
    async read() {
      if (!db) {
        const request = indexedDB.open(name, version);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains(archive)) {
            request.result.createObjectStore(archive);
          }
        };
        db = await result(request);
      }
      return readCurrent(db);
    },
    write(state) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(archive, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
        tx.objectStore(archive).put(state, key);
      });
    },
  };
}
