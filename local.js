/* Guitar notebook, standalone website: stands in for the Claude viewer's database and file storage,
   keeping everything in this browser's IndexedDB. Loaded only by the standalone index.html. */
(function () {
  'use strict';
  window.GL_STANDALONE = true;
  const DB_NAME = 'guitar-notebook', VER = 1;
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB_NAME, VER);
      r.onupgradeneeded = () => {
        const d = r.result;
        if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs');
        if (!d.objectStoreNames.contains('blobs')) d.createObjectStore('blobs');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
    return dbp;
  }
  function tx(store, mode, fn) {
    return open().then(d => new Promise((res, rej) => {
      const t = d.transaction(store, mode), s = t.objectStore(store);
      let out;
      Promise.resolve(fn(s)).then(v => { out = v; });
      t.oncomplete = () => res(out);
      t.onerror = () => rej(t.error);
      t.onabort = () => rej(t.error || new Error('storage aborted'));
    }));
  }
  const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const clone = v => v == null ? v : JSON.parse(JSON.stringify(v));

  /* documents are stored under "collection/id" */
  function listCol(col) {
    return tx('docs', 'readonly', s => {
      const range = IDBKeyRange.bound(col + '/', col + '/￿');
      return Promise.all([req(s.getAllKeys(range)), req(s.getAll(range))]);
    }).then(([keys, vals]) => keys.map((k, i) => ({ id: k.slice(col.length + 1), data: vals[i] }))
      .filter(x => !x.id.includes('/')));
  }
  const snapDoc = (id, data) => ({ id, exists: data !== undefined, data: () => clone(data) });
  const db = {
    doc(path) {
      return {
        get: () => tx('docs', 'readonly', s => req(s.get(path))).then(v => snapDoc(path.split('/').pop(), v)),
        set: data => tx('docs', 'readwrite', s => req(s.put(clone(data), path))).then(() => undefined),
        update: data => tx('docs', 'readwrite', async s => { const cur = await req(s.get(path)); return req(s.put(Object.assign({}, cur || {}, clone(data)), path)); }).then(() => undefined),
        delete: () => tx('docs', 'readwrite', s => req(s.delete(path))).then(() => undefined)
      };
    },
    collection(col) {
      return {
        doc: id => db.doc(col + '/' + id),
        get: () => listCol(col).then(rows => { const docs = rows.map(r => snapDoc(r.id, r.data)); return { docs, size: docs.length, empty: !docs.length, forEach: f => docs.forEach(f) }; }),
        onSnapshot(cb, err) {
          listCol(col).then(rows => cb({
            docChanges: () => rows.map(r => ({ type: 'added', doc: snapDoc(r.id, r.data) })),
            docs: rows.map(r => snapDoc(r.id, r.data)),
            metadata: { fromCache: false, hasPendingWrites: false }
          })).catch(e => err && err(e));
          return () => {};
        }
      };
    }
  };

  /* files (recordings, analysis data) */
  const newId = () => 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  const assets = {
    upload: (blob, opt) => { const id = newId(); const b = opt && opt.type && blob.type !== opt.type ? new Blob([blob], { type: opt.type }) : blob; return tx('blobs', 'readwrite', s => req(s.put(b, id))).then(() => ({ id, sizeBytes: b.size, contentType: b.type })); },
    get: id => tx('blobs', 'readonly', s => req(s.get(id))).then(b => { if (!b) throw new Error('recording not found on this device'); return b; }),
    delete: id => tx('blobs', 'readwrite', s => req(s.delete(id))).then(() => undefined),
    list: async () => {
      let bytes = 0, maxBytes = 0;
      try { const e = await navigator.storage.estimate(); bytes = e.usage || 0; maxBytes = e.quota || 0; } catch (e) {}
      return { assets: [], usage: { bytes, maxBytes } };
    }
  };
  window.GL_LOCAL_ASSETS = assets;
  window.claude = { use: name => Promise.resolve(name === 'db' ? db : name === 'assets' ? assets : null) };
  /* ask the browser not to clear this site's storage when space runs low */
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
})();
