/* Guitar notebook: core (utilities, music theory, storage, sound) */
window.G = window.G || {};
{
const G = window.G;

/* ---------- utilities ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function fmtDate(ts) {
  if (!ts) return '';
  const d = new Date(ts), now = new Date();
  const days = Math.floor((new Date(now.getFullYear(), now.getMonth(), now.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
  if (days === 0) return 'Today ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  if (days === 1) return 'Yesterday';
  if (days < 7) return days + ' days ago';
  return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== now.getFullYear() ? ' ' + d.getFullYear() : '');
}
const fmtDur = s => { s = Math.max(0, s || 0); const m = Math.floor(s / 60); return m + ':' + String(Math.floor(s % 60)).padStart(2, '0'); };
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
};
const clone = o => JSON.parse(JSON.stringify(o));
Object.assign(G, { $, $$, esc, uid, clamp, fmtDate, fmtDur, store, clone });
G.STANDALONE = !!window.GL_STANDALONE;
/* a stored file (recording, analysis) as a Blob, wherever it lives */
G.assetBlob = id => window.GL_LOCAL_ASSETS ? window.GL_LOCAL_ASSETS.get(id) : fetch('/_blob/' + id).then(r => { if (!r.ok) throw new Error('file ' + r.status); return r.blob(); });

/* ---------- theory ---------- */
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const pc = m => ((m % 12) + 12) % 12;
const noteName = m => NAMES[pc(m)] + (Math.floor(m / 12) - 1);
const pcName = m => NAMES[pc(m)];
function parseNote(s) {
  const m = String(s).trim().match(/^([A-Ga-g])([#b]?)(-?\d)$/);
  if (!m) return null;
  let n = NAMES.indexOf(m[1].toUpperCase());
  if (m[2] === '#') n++; else if (m[2] === 'b') n--;
  return n + (parseInt(m[3], 10) + 1) * 12;
}
const PRESETS = [
  { id: 't-std', name: 'Standard', notes: [40, 45, 50, 55, 59, 64] },
  { id: 't-daeace', name: 'DAEAC#E', notes: [38, 45, 52, 57, 61, 64] },
  { id: 't-dadgad', name: 'DADGAD', notes: [38, 45, 50, 55, 57, 62] },
  { id: 't-dadfad', name: 'Open D minor', notes: [38, 45, 50, 53, 57, 62] },
  { id: 't-opend', name: 'Open D', notes: [38, 45, 50, 54, 57, 62] },
  { id: 't-dropd', name: 'Drop D', notes: [38, 45, 50, 55, 59, 64] },
  { id: 't-openg', name: 'Open G', notes: [38, 43, 50, 55, 59, 62] }
];
PRESETS.forEach(t => t.builtin = true);
const tKey = notes => notes.join('-');
const tLetters = notes => notes.map(pcName).join('');
const tLabel = t => t ? (t.name && t.name !== tLetters(t.notes) ? t.name + ' · ' + tLetters(t.notes) : tLetters(t.notes)) : '';
const snapTuning = t => ({ id: t.id, name: t.name, notes: t.notes.slice() });

/* shapes: frets array index 0 = string 6 (low) ... 5 = string 1. null = muted. relative to capo */
function shapeText(frets) {
  const big = frets.some(f => f != null && f > 9);
  return frets.map(f => f == null ? 'x' : String(f)).join(big ? ' ' : '');
}
function parseShape(s) {
  s = String(s || '').trim().toLowerCase();
  if (!s) return null;
  let parts = /[\s,\-.]/.test(s) ? s.split(/[\s,\-.]+/).filter(Boolean) : [...s];
  if (parts.length !== 6) return null;
  const out = parts.map(p => p === 'x' ? null : (/^\d{1,2}$/.test(p) ? parseInt(p, 10) : NaN));
  return out.some(v => Number.isNaN(v) || (v != null && v > 24)) ? null : out;
}
const sounding = (frets, tuning, capo) => frets.map((f, i) => f == null ? null : tuning.notes[i] + (capo || 0) + f);

const FORMULAS = [
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['5', [0, 7]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]],
  ['add9', [0, 2, 4, 7]], ['m(add9)', [0, 2, 3, 7]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['6/9', [0, 2, 4, 7, 9]],
  ['maj7', [0, 4, 7, 11]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]], ['m(maj7)', [0, 3, 7, 11]],
  ['maj9', [0, 2, 4, 7, 11]], ['9', [0, 2, 4, 7, 10]], ['m9', [0, 2, 3, 7, 10]], ['m(maj9)', [0, 2, 3, 7, 11]],
  ['7sus4', [0, 5, 7, 10]], ['9sus4', [0, 2, 5, 7, 10]], ['maj7sus2', [0, 2, 7, 11]], ['sus4(add9)', [0, 2, 5, 7]],
  ['add11', [0, 4, 5, 7]], ['m(add11)', [0, 3, 5, 7]], ['m7(11)', [0, 3, 5, 7, 10]], ['m11', [0, 2, 3, 5, 7, 10]],
  ['maj13', [0, 2, 4, 7, 9, 11]], ['maj7(13)', [0, 4, 7, 9, 11]], ['maj7(#11)', [0, 4, 6, 7, 11]], ['maj9(#11)', [0, 2, 4, 6, 7, 11]],
  ['6/9(#11)', [0, 2, 4, 6, 7, 9]], ['13', [0, 2, 4, 7, 9, 10]], ['7(13)', [0, 4, 7, 9, 10]], ['maj7sus2(13)', [0, 2, 7, 9, 11]],
  ['13sus4', [0, 2, 5, 7, 9, 10]], ['dim', [0, 3, 6]], ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['aug', [0, 4, 8]],
  ['maj7sus4', [0, 5, 7, 11]], ['6sus2', [0, 2, 7, 9]], ['m6/9', [0, 2, 3, 7, 9]], ['7sus2', [0, 2, 7, 10]]
];
function chordName(midis) {
  const ms = midis.filter(m => m != null);
  if (!ms.length) return '';
  const bass = Math.min(...ms);
  const set = [...new Set(ms.map(pc))];
  if (set.length === 1) return pcName(bass) + (ms.length > 1 ? ' (octaves)' : '');
  let best = null;
  set.forEach(root => {
    const iv = new Set(set.map(p => pc(p - root)));
    FORMULAS.forEach(([suf, f], fi) => {
      const fs = new Set(f);
      let ok = false, no5 = false;
      if (iv.size === fs.size && [...iv].every(x => fs.has(x))) ok = true;
      else if (fs.has(7) && !iv.has(7) && iv.size === fs.size - 1 && [...iv].every(x => fs.has(x)) && f.length > 3) { ok = true; no5 = true; }
      if (!ok) return;
      const score = (root === pc(bass) ? 0 : 6) + (no5 ? 2 : 0) + fi * 0.05;
      if (!best || score < best.score) best = { score, name: pcName(root) + suf + (root === pc(bass) ? '' : '/' + pcName(bass)) };
    });
  });
  return best ? best.name : set.map(p => pcName(p)).join(' ');
}
function autoFingers(frets, barres) {
  const out = frets.map(f => f == null ? null : 0);
  const b = (barres || [])[0];
  const pts = [];
  frets.forEach((f, i) => { if (f != null && f > 0) pts.push({ i, f }); });
  let next = 1;
  if (b) {
    pts.forEach(p => { if (p.f === b.fret && p.i >= b.from && p.i <= b.to) { out[p.i] = 1; p.done = true; } });
    next = 2;
  }
  pts.filter(p => !p.done).sort((a, c) => a.f - c.f || a.i - c.i).forEach(p => { out[p.i] = next <= 4 ? next++ : 0; });
  return out;
}
Object.assign(G, { NAMES, pc, noteName, pcName, parseNote, PRESETS, tKey, tLetters, tLabel, snapTuning, shapeText, parseShape, sounding, chordName, autoFingers });

/* ---------- library store ---------- */
const COLS = { chord: 'gl-chords', prog: 'gl-progs', riff: 'gl-riffs', tuning: 'gl-tunings', col: 'gl-cols' };
const LIB = { items: new Map(), settings: null, mode: 'loading', listeners: new Set() };
const pending = new Map(), timers = new Map(), dirty = new Set();
let db = null, assets = null, statusFn = () => {};
const DEFAULT_SETTINGS = { tuningId: 't-daeace', capo: 2, start: 'home', onboarded: false, favTunings: ['t-daeace', 't-dadgad'], pps: 140 };

LIB.settings = Object.assign({}, DEFAULT_SETTINGS, store.get('gl.settings', {}));
function emit(kind) { LIB.listeners.forEach(fn => { try { fn(kind); } catch (e) { console.error(e); } }); }
function all(kind, withDeleted) {
  const out = [];
  LIB.items.forEach(v => { if (v.kind === kind && (withDeleted || !v.deleted)) out.push(v); });
  return out;
}
const get = id => LIB.items.get(id);
function strip(o) { const c = clone(o); delete c._local; return c; }

function backupLocal() {
  const arr = []; LIB.items.forEach(v => arr.push(v));
  store.set('gl.mirror', { at: Date.now(), items: arr, settings: LIB.settings });
}
let mirrorT = null;
const mirrorSoon = () => { clearTimeout(mirrorT); mirrorT = setTimeout(backupLocal, 1500); };

function setStatus(s) { LIB.status = s; statusFn(s); }
let active = 0; const waitQ = [];
async function limit(fn) {
  if (active >= 3) await new Promise(r => waitQ.push(r));
  active++;
  try { return await fn(); } finally { active--; const n = waitQ.shift(); if (n) setTimeout(n, 120); }
}
async function writeDoc(item) {
  if (!db) { mirrorSoon(); setStatus(LIB.mode === 'local' ? 'local' : 'saved'); return; }
  const path = COLS[item.kind] + '/' + item.id;
  const run = async () => {
    const data = strip(LIB.items.get(item.id) || item);
    try { await db.doc(path).set(data); }
    catch (e) {
      if (e && e.code === 'unavailable') { await new Promise(r => setTimeout(r, 800 + Math.random() * 600)); await db.doc(path).set(data); }
      else throw e;
    }
  };
  const p = (pending.get(item.id) || Promise.resolve()).then(() => limit(run)).then(() => {
    if (pending.get(item.id) === p) { pending.delete(item.id); dirty.delete(item.id); }
    if (!pending.size) setStatus('saved');
  }).catch(e => {
    console.error(e); pending.delete(item.id);
    setStatus(e && e.code === 'quota_exceeded' ? 'full' : 'error');
  });
  pending.set(item.id, p);
  setStatus('saving');
  mirrorSoon();
  return p;
}
function save(item, opts) {
  opts = opts || {};
  if (!opts.keepTime) item.updated = Date.now();
  if (!item.created) item.created = item.updated || Date.now();
  LIB.items.set(item.id, item);
  dirty.add(item.id);
  clearTimeout(timers.get(item.id));
  if (opts.now) { timers.delete(item.id); writeDoc(item); }
  else { setStatus('saving'); timers.set(item.id, setTimeout(() => { timers.delete(item.id); writeDoc(item); }, 500)); }
  if (!opts.quiet) emit(item.kind);
  return item;
}
function flush() { timers.forEach((t, id) => { clearTimeout(t); const it = LIB.items.get(id); if (it) writeDoc(it); }); timers.clear(); }
function trash(item) { item.deleted = Date.now(); save(item, { now: true }); }
function restore(item) { delete item.deleted; save(item, { now: true }); }
async function destroy(item) {
  LIB.items.delete(item.id);
  emit(item.kind);
  if (item.kind === 'riff' && item.audio && assets) { try { await assets.delete(item.audio.id); } catch (e) { console.warn(e); } }
  if (item.recs && assets) for (const r of item.recs) { try { await assets.delete(r.id); } catch (e) { console.warn(e); } }
  if (db) { try { await db.doc(COLS[item.kind] + '/' + item.id).delete(); } catch (e) { console.error(e); setStatus('error'); } }
  mirrorSoon();
}
let settingsT = null;
function saveSettings() {
  store.set('gl.settings', LIB.settings);
  if (!db) return;
  clearTimeout(settingsT);
  settingsT = setTimeout(() => { db.doc('gl-settings/main').set(clone(LIB.settings)).catch(e => console.warn(e)); }, 400);
}

async function init(onStatus) {
  statusFn = onStatus || statusFn;
  LIB.settings = Object.assign({}, DEFAULT_SETTINGS, store.get('gl.settings', {}));
  let dbx = null;
  try { dbx = window.claude && window.claude.use ? await Promise.race([window.claude.use('db'), new Promise(r => setTimeout(() => r(null), 10000))]) : null; } catch (e) { dbx = null; }
  try { assets = window.claude && window.claude.use ? await window.claude.use('assets') : null; } catch (e) { assets = null; }
  G.assets = assets;
  if (!dbx) {
    LIB.mode = 'local';
    const m = store.get('gl.mirror', null);
    if (m && Array.isArray(m.items)) m.items.forEach(v => LIB.items.set(v.id, v));
    setStatus('local');
    emit('all');
    return;
  }
  db = dbx; G.db = dbx;
  const kinds = Object.keys(COLS);
  const first = new Set();
  await new Promise(resolve => {
    const timer = setTimeout(() => { setStatus('slow'); resolve(); }, 10000);
    const done = k => { first.add(k); if (first.size === kinds.length + 1) { clearTimeout(timer); resolve(); } };
    kinds.forEach(kind => {
      db.collection(COLS[kind]).onSnapshot(snap => {
        let changed = false;
        snap.docChanges().forEach(ch => {
          const d = ch.doc.data(); const id = ch.doc.id;
          if (dirty.has(id) || pending.has(id) || timers.has(id)) return;
          if (ch.type === 'removed') { if (LIB.items.has(id) && !snap.metadata.hasPendingWrites) { LIB.items.delete(id); changed = true; } return; }
          if (!d) return;
          const cur = LIB.items.get(id);
          if (!cur || (d.updated || 0) > (cur.updated || 0)) { LIB.items.set(id, clone(d)); changed = true; }
        });
        if (!snap.metadata.fromCache) done(kind);
        if (changed) emit(kind);
      }, err => { console.error(err); setStatus('error'); done(kind); });
    });
    db.doc('gl-settings/main').get().then(s => {
      if (s.exists) LIB.settings = Object.assign({}, DEFAULT_SETTINGS, s.data());
      done('settings');
    }).catch(e => { console.warn(e); done('settings'); });
  });
  LIB.mode = 'db';
  if (LIB.status !== 'slow') setStatus('saved');
  emit('all');
}
LIB.flush = flush;
window.addEventListener('pagehide', flush);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(); });
Object.assign(G, { LIB, COLS, all, get, save, trash, restore, destroy, saveSettings, initStore: init, backupLocal });

/* tunings: built-in presets plus saved custom ones */
function tunings() {
  const custom = all('tuning');
  return PRESETS.map(t => Object.assign({}, t, { fav: (LIB.settings.favTunings || []).includes(t.id) })).concat(custom);
}
function tuningById(id) { return tunings().find(t => t.id === id) || PRESETS[1]; }
function current() { return { tuning: tuningById(LIB.settings.tuningId), capo: LIB.settings.capo || 0 }; }
Object.assign(G, { tunings, tuningById, current });

/* ---------- sound ---------- */
let ctx = null, master = null;
function actx() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain(); master.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3;
    master.connect(comp); comp.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
const bufCache = new Map();
function pluckBuffer(midi) {
  const key = Math.round(midi * 4);
  if (bufCache.has(key)) return bufCache.get(key);
  const sr = ctx.sampleRate, f = 440 * Math.pow(2, (midi - 69) / 12);
  const len = Math.floor(sr * 3.2), N = Math.max(2, Math.round(sr / f));
  const buf = ctx.createBuffer(1, len, sr), d = buf.getChannelData(0);
  const ring = new Float32Array(N);
  let seed = 12345 + key;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) ring[i] = rnd() * 2 - 1;
  for (let i = 1; i < N; i++) ring[i] = 0.5 * ring[i] + 0.5 * ring[i - 1];
  const decay = 0.996 + Math.min(0.0035, (60 - Math.min(60, midi - 30)) * 0.00006);
  let idx = 0, prev = 0;
  for (let i = 0; i < len; i++) {
    const cur = ring[idx];
    const nxt = ring[(idx + 1) % N];
    const v = decay * 0.5 * (cur + nxt);
    ring[idx] = v; d[i] = cur * 0.6 + prev * 0.4; prev = cur;
    idx = (idx + 1) % N;
  }
  for (let i = 0; i < 64; i++) d[i] *= i / 64;
  bufCache.set(key, buf);
  return buf;
}
function pluck(midi, when, vel, dur, dest) {
  const c = actx(); if (!c) return null;
  const src = c.createBufferSource(); src.buffer = pluckBuffer(midi);
  const g = c.createGain();
  const t = when || c.currentTime;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime((vel == null ? 0.5 : vel) * 0.55, t + 0.004);
  const end = t + (dur || 2.6);
  g.gain.setTargetAtTime(0.0001, end - 0.05, 0.06);
  src.connect(g); g.connect(dest || master);
  src.start(t); src.stop(end + 0.4);
  return { src, g };
}
function strum(midis, when, dir, vel, dur, gap) {
  const c = actx(); if (!c) return;
  const t0 = when || c.currentTime + 0.02;
  let ms = midis.filter(m => m != null);
  if (dir === 'up') ms = ms.slice().reverse();
  ms.forEach((m, i) => pluck(m, t0 + i * (gap == null ? 0.022 : gap), (vel || 0.5) * (dir === 'up' ? 0.8 : 1), dur));
}
function click(when, accent) {
  const c = actx(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.frequency.value = accent ? 1600 : 1100;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.28, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g); g.connect(master); o.start(when); o.stop(when + 0.06);
}
/* scheduler used by metronome and progression playback */
function makeScheduler(tick) {
  let timer = null, next = 0, step = 0, running = false;
  const api = {
    start(interval) {
      const c = actx(); if (!c) return false;
      api.stop(); running = true; step = 0; next = c.currentTime + 0.08;
      timer = setInterval(() => {
        while (next < c.currentTime + 0.12) { const dt = tick(step, next); next += dt || interval(); step++; if (!running) break; }
      }, 25);
      return true;
    },
    stop() { running = false; clearInterval(timer); timer = null; },
    get running() { return running; }
  };
  return api;
}
Object.assign(G, { actx, pluck, strum, click, makeScheduler, getMaster: () => master });
}
