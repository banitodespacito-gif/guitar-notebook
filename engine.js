/* Guitar notebook: progression engine.
   Finds every playable in-key chord for any tuning, plans chord roots from a corpus of real songs,
   searches voicings for voice leading, melody, bass and colour, and learns from critiques.
   Research: research/progression-engine-research.txt in the project files.
   Pure logic, no DOM. Works in the browser (window.GEngine) and in node (module.exports). */
(function () {
'use strict';
const pc = m => ((m % 12) + 12) % 12;
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0;
const noteName = (m, flat) => (flat ? FLATS : NAMES)[pc(m)] + (Math.floor(m / 12) - 1);

/* ---------- keys ---------- */
const MAJOR = [0, 2, 4, 5, 7, 9, 11];
/* key = { tonic: pc, minor: bool }. Everything is computed in the major frame (relative major). */
const frameTonic = key => key.minor ? pc(key.tonic + 3) : pc(key.tonic);
const useFlats = key => [5, 10, 3, 8, 1].includes(frameTonic(key));
const pname = (p, key) => (useFlats(key) ? FLATS : NAMES)[pc(p)];
function keyLabel(key) { return pname(key.tonic, key) + (key.minor ? ' minor' : ' major'); }
function guessKey(notes) {
  const pcs = [...new Set(notes.map(pc))];
  const low = pc(notes[0]);
  /* open strings as a major or minor chord on the lowest string */
  if (pcs.includes(pc(low + 4)) && !pcs.includes(pc(low + 3))) return { tonic: low, minor: false };
  if (pcs.includes(pc(low + 3)) && !pcs.includes(pc(low + 4))) return { tonic: low, minor: true };
  /* otherwise the major key on a string note that holds every open string */
  for (const t of [low].concat(notes.map(pc))) if (pcs.every(p => MAJOR.includes(pc(p - t)))) return { tonic: t, minor: false };
  return { tonic: low, minor: false };
}

/* ---------- chord types ---------- */
/* [suffix, intervals, extension count] ; no diminished or augmented chords */
const TYPES = [
  ['', [0, 4, 7]], ['m', [0, 3, 7]], ['5', [0, 7]], ['sus2', [0, 2, 7]], ['sus4', [0, 5, 7]],
  ['add9', [0, 2, 4, 7]], ['m(add9)', [0, 2, 3, 7]], ['6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['6/9', [0, 2, 4, 7, 9]],
  ['maj7', [0, 4, 7, 11]], ['7', [0, 4, 7, 10]], ['m7', [0, 3, 7, 10]],
  ['maj9', [0, 2, 4, 7, 11]], ['9', [0, 2, 4, 7, 10]], ['m9', [0, 2, 3, 7, 10]],
  ['7sus4', [0, 5, 7, 10]], ['9sus4', [0, 2, 5, 7, 10]], ['maj7sus2', [0, 2, 7, 11]], ['sus4(add9)', [0, 2, 5, 7]],
  ['add11', [0, 4, 5, 7]], ['m(add11)', [0, 3, 5, 7]], ['m7(11)', [0, 3, 5, 7, 10]], ['m11', [0, 2, 3, 5, 7, 10]],
  ['maj13', [0, 2, 4, 7, 9, 11]], ['maj7(13)', [0, 4, 7, 9, 11]], ['maj7(#11)', [0, 4, 6, 7, 11]], ['maj9(#11)', [0, 2, 4, 6, 7, 11]],
  ['6/9(#11)', [0, 2, 4, 6, 7, 9]], ['13', [0, 2, 4, 7, 9, 10]], ['7sus2', [0, 2, 7, 10]], ['maj7sus2(13)', [0, 2, 7, 9, 11]],
  ['13sus4', [0, 2, 5, 7, 9, 10]], ['maj7sus4', [0, 5, 7, 11]], ['6sus2', [0, 2, 7, 9]], ['m6/9', [0, 2, 3, 7, 9]],
  ['add#11', [0, 4, 6, 7]], ['m7(add11)', [0, 3, 5, 7, 10]]
];
const ID_CACHE = new Map();
function identify(midis) {
  const bass = Math.min(...midis);
  const set = [...new Set(midis.map(pc))].sort((a, b) => a - b);
  const ik = pc(bass) + ':' + set.join(',');
  if (ID_CACHE.has(ik)) return ID_CACHE.get(ik);
  const r = identify0(bass, set);
  ID_CACHE.set(ik, r);
  return r;
}
function identify0(bass, set) {
  let best = null;
  set.forEach(root => {
    const iv = new Set(set.map(p => pc(p - root)));
    TYPES.forEach(([suf, f], fi) => {
      const fs = new Set(f);
      let ok = false, no5 = false;
      if (iv.size === fs.size && [...iv].every(x => fs.has(x))) ok = true;
      else if (f.length > 3 && fs.has(7) && !iv.has(7) && iv.size === fs.size - 1 && [...iv].every(x => fs.has(x))) { ok = true; no5 = true; }
      if (!ok) return;
      const score = (root === pc(bass) ? 0 : 6) + (no5 ? 2 : 0) + fi * 0.05;
      if (!best || score < best.score) best = { score, root, suf, f, no5 };
    });
  });
  if (!best) return null;
  const third = best.f.includes(4) ? 'maj' : best.f.includes(3) ? 'min' : 'none';
  return { root: best.root, suf: best.suf, third, ext: best.f.filter(x => ![0, 3, 4, 7].includes(x)).length, no5: best.no5, rootPos: best.root === pc(bass) };
}

/* ---------- functions (numerals) ---------- */
const DIATONIC = { 0: 'I', 2: 'ii', 4: 'iii', 5: 'IV', 7: 'V', 9: 'vi' };
/* borrowed: [semis from major tonic, third, label, notes it may add] */
const BORROWED = [
  [10, 'maj', 'bVII', [10]], [8, 'maj', 'bVI', [8, 3, 10]], [3, 'maj', 'bIII', [3, 10]], [5, 'min', 'iv', [8, 3]],
  [0, 'min', 'i', [3, 10, 8]], [7, 'min', 'v', [10, 3]], [2, 'maj', 'II', [6]], [4, 'maj', 'III', [8]]
];
const LABEL_PLAIN = {
  I: 'home chord', ii: 'two chord', iii: 'three chord', IV: 'four chord', V: 'five chord', vi: 'six chord (the sad home)',
  bVII: 'flat seven (borrowed)', bVI: 'flat six (borrowed)', bIII: 'flat three (borrowed)', iv: 'minor four (borrowed)',
  i: 'minor home (borrowed)', v: 'minor five (borrowed)', II: 'major two (borrowed)', III: 'major three (borrowed)'
};
/* numerals as a reader expects them: counted from the minor tonic in a minor key */
const MIN_ROM = ['I', 'bII', 'II', 'III', '#III', 'IV', '#IV', 'V', 'VI', '#VI', 'VII', '#VII'];
function displayLabel(label, key) {
  if (!key || !key.minor) return label;
  const semis = pc(LABEL_ROOT[label] - 9);
  const r = MIN_ROM[semis];
  return MINOR_LABELS[label] ? r.replace(/[IV]+/, x => x.toLowerCase()) : r;
}
const isBorrowed = l => !(l in { I: 1, ii: 1, iii: 1, IV: 1, V: 1, vi: 1 });
const LABEL_ROOT = { I: 0, ii: 2, iii: 4, IV: 5, V: 7, vi: 9, bVII: 10, bVI: 8, bIII: 3, iv: 5, i: 0, v: 7, II: 2, III: 4 };
const MINOR_LABELS = { ii: 1, iii: 1, vi: 1, iv: 1, i: 1, v: 1 };
function labelFor(id, frame) {
  const r = pc(id.root - frame);
  return { r };
}

/* ---------- corpus ---------- */
/* Progressions in the major frame. Ben's loops count double. Sources: research/progression-numerals-sad-emo.txt
   (67 progressions: Billie Eilish, Elliott Smith, American Football, Mineral, Sunny Day Real Estate, Phoebe Bridgers,
   Dead Calm, Bon Iver, Hooktheory schemas) and Open Music Theory modal schemas. */
const CORPUS = [
  ['vi IV I V', 2], ['I vi I IV', 2], ['I ii iii IV', 2], ['IV I vi I', 2], ['I iii vi IV', 2], ['I vii V iii', 1], ['vii vi V IV', 1],
  ['I iii vi IV', 1], ['I IV', 1], ['I vi', 1], ['I iii vi IV', 1], ['IV V vi V I', 1], ['IV iii vi I', 1], ['IV V vi', 1],
  ['IV V I vi ii', 1], ['IV V I vi IV', 1], ['I vi', 1], ['I iii IV', 1], ['vi I IV vii I', 1], ['IV ii V iii V', 1], ['I vi ii V', 1],
  ['IV V iii vi V', 1], ['I IV V vi V', 1], ['vi I IV ii IV', 1], ['I vi V', 1], ['I IV', 1], ['vi V IV', 1], ['vi I IV', 1],
  ['I V IV I', 1], ['vi IV I', 1], ['I V vi IV', 1], ['vi I V I', 1], ['I IV I V', 1], ['vi ii iii I ii', 1], ['I V IV V', 1],
  ['vi iii vi V', 1], ['vi IV vi vii', 1], ['vi IV V IV', 1], ['vi IV I V vi', 1], ['IV V vi V I', 1], ['vi I IV', 1], ['vi IV', 1],
  ['I IV I ii vi', 1], ['IV I ii IV I', 1], ['iii vi IV I', 1], ['IV iv', 1], ['ii V vi', 1], ['I V vi V IV', 1], ['IV V vi I', 1],
  ['I IV iv I', 1], ['I ii vi V IV', 1], ['IV I V IV vi', 1], ['vi IV I V', 1], ['vi V IV', 1], ['IV V vi V', 1], ['vi I V IV', 1],
  ['vi IV V iii', 1], ['vi V IV V', 1], ['I V IV I', 1], ['IV ii vi iii', 1], ['IV V iii vi', 1], ['I vi IV V', 1], ['I vi ii V', 1],
  ['vi IV I V', 1], ['I V vi IV', 1], ['IV I V vi', 1], ['IV V vi I', 1],
  /* modal schemas and borrowed colour (Open Music Theory; Radiohead Creep I III IV iv; Mom Jeans; Elliott Smith) */
  ['vi V IV V', 1], ['I bVII IV I', 2], ['bVI bVII I', 2], ['I II IV I', 1], ['I II', 1], ['II IV I', 1], ['I III IV iv', 2],
  ['I IV iv I', 1], ['vi IV iv I', 1], ['I bVI bVII I', 1], ['vi bVII I', 1], ['I bIII IV I', 1], ['IV iv I', 1],
  ['I v IV I', 1], ['i bVII bVI bVII', 1], ['I III vi IV', 1], ['vi III IV I', 1], ['IV bVII I', 1], ['I bVII vi IV', 1]
];
/* de Clercq and Temperley 2011 rock corpus counts, divided by 40 */
const ROCK = [['I', 'IV', 26], ['I', 'V', 18], ['I', 'bVII', 12], ['IV', 'I', 29], ['V', 'I', 20], ['bVII', 'I', 10], ['bVI', 'I', 5], ['vi', 'I', 4], ['ii', 'I', 3]];
const LABELS = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'bVII', 'bVI', 'bIII', 'iv', 'i', 'v', 'II', 'III'];
let TRANS = null;
function buildTrans() {
  const c = {}; LABELS.forEach(a => { c[a] = {}; LABELS.forEach(b => c[a][b] = 0); });
  CORPUS.forEach(([s, w]) => {
    const p = s.split(' ').filter(x => LABELS.includes(x) || x === 'vii');
    const seq = p.filter(x => x !== 'vii');
    for (let i = 0; i < seq.length - 1; i++) if (seq[i] !== seq[i + 1]) c[seq[i]][seq[i + 1]] += w;
    if (seq.length === 4 && seq[3] !== seq[0]) c[seq[3]][seq[0]] += w * 0.5;
  });
  ROCK.forEach(([a, b, n]) => c[a][b] += n * 0.5);
  const P = {};
  LABELS.forEach(a => {
    const tot = LABELS.reduce((s, b) => s + c[a][b], 0);
    P[a] = {};
    LABELS.forEach(b => { const prior = isBorrowed(b) ? 0.15 : 0.6; P[a][b] = a === b ? 0.004 : (c[a][b] + prior) / (tot + prior * 6 + 0.15 * 8); });
  });
  TRANS = P;
}
buildTrans();
const tp = (a, b, st) => {
  let p = TRANS[a] && TRANS[a][b] != null ? TRANS[a][b] : 0.01;
  const m = st && st.trans && st.trans[a + '>' + b];
  if (m) p *= Math.exp(clamp(m, -3, 3) * 0.35);
  return clamp(p, 0.002, 0.95);
};
const surprisal = (a, b, st) => -Math.log2(tp(a, b, st));

/* ---------- chord finder ---------- */
const CACHE = new Map();
function fingersNeeded(frets) {
  const fr = frets.map((f, i) => ({ f, i })).filter(x => x.f != null && x.f > 0);
  if (fr.length <= 4) return fr.length;
  const minF = Math.min(...fr.map(x => x.f));
  const at = fr.filter(x => x.f === minF).map(x => x.i);
  const lo = Math.min(...at), hi = Math.max(...at);
  for (let i = lo; i <= hi; i++) if (frets[i] === 0) return 9;
  return 1 + fr.filter(x => x.f > minF).length;
}
function enumerate(tuning, key) {
  const T = tuning.notes;
  const ck = T.join('-') + '|' + frameTonic(key);
  if (CACHE.has(ck)) return CACHE.get(ck);
  const frame = frameTonic(key);
  const okPc = p => MAJOR.includes(pc(p - frame)) || [3, 6, 8, 10].includes(pc(p - frame)); /* the key plus the notes borrowed chords use */
  const seen = new Set(), out = [], bySig = new Map();
  const MAXF = 14;
  for (let p = 1; p <= MAXF - 3; p++) {
    const opts = T.map(n => [null, 0, p, p + 1, p + 2, p + 3].filter(f => f == null || okPc(n + f)));
    const cur = new Array(6);
    const rec = i => {
      if (i === 6) { consider(cur.slice()); return; }
      for (const f of opts[i]) { cur[i] = f; rec(i + 1); }
    };
    rec(0);
  }
  function consider(fr) {
    const k = fr.map(f => f == null ? 'x' : f).join('.');
    if (seen.has(k)) return; seen.add(k);
    /* mutes: a run from string 6 up, plus at most one muted string right above the bass string */
    let i = 0; while (i < 6 && fr[i] == null) i++;
    if (i > 2) return;
    const rest = fr.slice(i + 1);
    const mutedAfter = rest.map((f, j) => f == null ? j : -1).filter(j => j >= 0);
    if (mutedAfter.length > 1 || (mutedAfter.length === 1 && mutedAfter[0] !== 0)) return;
    const nStr = fr.filter(f => f != null).length;
    if (nStr < 4) return;
    const fretted = fr.filter(f => f != null && f > 0);
    if (fretted.length && Math.max(...fretted) - Math.min(...fretted) > 3) return;
    const fing = fingersNeeded(fr);
    if (fing > 4) return;
    const mids = fr.map((f, s) => f == null ? null : T[s] + f);
    const ms = mids.filter(m => m != null);
    /* no pitch played on three strings */
    const cnt = {}; for (const m of ms) { cnt[m] = (cnt[m] || 0) + 1; if (cnt[m] > 2) return; }
    const id = identify(ms);
    if (!id) return;
    const ch = describe(fr, mids, id, frame, fing);
    if (!ch) return;
    const prev = bySig.get(ch.sig);
    const cost = c => c.fing * 2 + c.minF * 0.3 + (c.maxF - c.minF);
    if (!prev) { bySig.set(ch.sig, ch); out.push(ch); }
    else if (cost(ch) < cost(prev)) { out[out.indexOf(prev)] = ch; bySig.set(ch.sig, ch); }
  }
  CACHE.set(ck, out);
  return out;
}
function describe(fr, mids, id, frame, fing) {
  const ms = mids.filter(m => m != null);
  const pcs = [...new Set(ms.map(pc))];
  const outs = pcs.map(p => pc(p - frame)).filter(x => !MAJOR.includes(x));
  const r = pc(id.root - frame);
  let label = null;
  if (!outs.length) {
    label = DIATONIC[r] || null;
    if (!label) return null;
  } else {
    for (const [br, th, l, allow] of BORROWED) {
      if (br !== r) continue;
      if (th !== id.third && !(id.third === 'none' && false)) continue;
      if (outs.every(o => allow.includes(o))) { label = l; break; }
    }
    if (!label) return null;
  }
  const bass = Math.min(...ms), top = Math.max(...ms);
  const fretted = fr.filter(f => f != null && f > 0);
  const minF = fretted.length ? Math.min(...fretted) : 0, maxF = fretted.length ? Math.max(...fretted) : 0;
  const name = NAMES[id.root] + id.suf + (id.rootPos ? '' : '/' + NAMES[pc(bass)]);
  const sorted = ms.slice().sort((a, b) => a - b);
  return {
    frets: fr, shape: shapeText(fr), mids, sorted, bass, top, pcs, root: id.root, suf: id.suf, third: id.third, ext: id.ext,
    rootPos: id.rootPos, name, label, borrowed: isBorrowed(label), outs, nStr: ms.length, fing, minF, maxF,
    open: fr.filter(f => f === 0).length, sig: sorted.join('.'), f: chordFeatures(sorted, fr, id, fing, minF, maxF)
  };
}
function shapeText(fr) { const big = fr.some(f => f != null && f > 9); return fr.map(f => f == null ? 'x' : String(f)).join(big ? '.' : ''); }
function parseShape(s) {
  s = String(s).trim().toLowerCase();
  const parts = /[\s,.\-]/.test(s) ? s.split(/[\s,.\-]+/).filter(Boolean) : [...s];
  if (parts.length !== 6) return null;
  return parts.map(p => p === 'x' ? null : parseInt(p, 10));
}

/* interval roughness: 0 unison .. 1 half step, by interval class, larger when low */
const ROUGH = [0, 1, 0.55, 0.22, 0.18, 0.1, 0.45, 0.03, 0.2, 0.16, 0.35, 0.7];
function chordFeatures(s, fr, id, fing, minF, maxF) {
  let rough = 0, mud = 0, rubSemi = 0, rubTone = 0;
  const bass = s[0];
  for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
    const a = s[i], d = s[j] - s[i];
    if (d === 0) continue;
    const oct = Math.floor(d / 12);
    let r = ROUGH[d % 12] * Math.pow(0.45, oct);
    const low = clamp((60 - a) / 14, 0, 1.4);
    r *= 1 + low * (d <= 4 ? 1.2 : 0.3);
    rough += r;
    if ((d <= 4 && a < 48) || (d <= 2 && a < 55)) mud += 1;
    if (i > 0 && a >= 54 && d <= 2) { if (d === 1) rubSemi = 1; else rubTone = 1; }
  }
  const second = s[1] - s[0];
  const gap = s[1] < 60 && [3, 4, 7, 12].includes(second) ? 1 : [5, 8, 9].includes(second) ? 0.5 : 0;
  const bassLow = bass <= 50;
  return {
    full: s.length / 6,
    low: clamp((55 - bass) / 17, 0, 1),
    gap,
    rough: clamp(rough / 3, 0, 1.5),
    mud: clamp(mud / 2, 0, 1.5),
    open: fr.filter(f => f === 0).length / s.length,
    rub: bassLow ? Math.max(rubSemi, rubTone * 0.5) : 0,
    ext: clamp(id.ext / 3, 0, 1),
    fingers: fing / 4,
    stretch: fing ? (maxF - minF) / 3 : 0,
    height: clamp(minF / 12, 0, 1),
    rootpos: id.rootPos ? 1 : 0,
    third: id.third === 'none' ? 0 : 1,
    dbl: new Set(s).size < s.length ? 1 : 0
  };
}

/* ---------- weights (what the engine values; critiques move these) ---------- */
const C0 = { full: 0.35, low: 0.35, gap: 0.7, rough: -0.5, mud: -0.9, open: 0.45, rub: 0.35, ext: 0.25, fingers: -0.35, stretch: -0.3, height: -0.1, rootpos: 0.15, third: 0.25, dbl: -0.05 };
const W0 = { expect: 0.9, surp: 0.8, novel: 0, vl: -0.7, roof: -1.6, melody: 1.1, bass: 0.8, bdist: 0.5, contrary: 0.35, susp: 0.6, common: 0.35, tension: 0.45, pull: 0.6, hand: -0.5, borrow: -0.35, minor: 0, chordQ: 1.0, minQ: 0.6, variety: 0.3, power: 0.25, pedal: 0, high: -0.2, tonic: 0.1 };
const STRATS = {
  melody: { name: 'Singing top line', how: 'The top note carries a tune, so pick or strum so the high string comes through.' },
  walk: { name: 'Walking bass', how: 'Thumb on the bass, fingers on the top strings. Let the bass walk.' },
  pedal: { name: 'Pedal and slide', how: 'Let the low string ring under every chord while the shape on top moves.' },
  strum: { name: 'Big strummed chords', how: 'Full strums, let each chord ring for the whole bar.' },
  schema: { name: 'Real-song pattern', how: 'Strum or pick. The chord order comes from a pattern used in real songs.' },
  colour: { name: 'One colour chord', how: 'Strum slowly and let the borrowed chord ring a little longer.' },
  high: { name: 'Up the neck, open strings ringing', how: 'Pick the strings one at a time so the open strings ring against the fretted notes.' }
};
function newState() { return { v: 1, W: {}, C: {}, strat: {}, shapes: {}, types: {}, trans: {}, fmean: {}, n: 0, log: [] }; }
const wget = (st, k) => (W0[k] || 0) + ((st && st.W && st.W[k]) || 0);
const cget = (st, k) => (C0[k] || 0) + ((st && st.C && st.C[k]) || 0);
const typeKey = ch => ch.suf + '|' + (ch.rootPos ? 'r' : pc(ch.bass - ch.root));
function chordScore(ch, st, extra) {
  let s = 0;
  for (const k in C0) s += cget(st, k) * ch.f[k];
  if (extra) for (const k in extra) s += extra[k] * (ch.f[k] != null ? ch.f[k] : 0);
  if (st) {
    const m = st.shapes[ch.sig]; if (m) s += clamp(m, -3, 3) * 0.45;
    const t = st.types[typeKey(ch)]; if (t) s += clamp(t, -3, 3) * 0.12;
  }
  return s;
}

/* ---------- progression features ---------- */
function upperDist(a, b) {
  const A = a.sorted.slice(1), B = b.sorted.slice(1);
  const near = (x, Y) => Math.min(...Y.map(y => Math.abs(x - y)));
  return (A.reduce((s, x) => s + near(x, B), 0) + B.reduce((s, y) => s + near(y, A), 0)) / 2;
}
function chordTension(ch) {
  const fn = { I: 0, vi: 0.2, IV: 0.25, iii: 0.35, ii: 0.4, V: 0.6 }[ch.label];
  let t = fn == null ? 0.5 : fn;
  if (ch.third === 'none' && ch.suf !== '5') t += 0.2;
  if (/7|9|11|13/.test(ch.suf) && ch.label === 'V') t += 0.1;
  if (!ch.rootPos) t += 0.15;
  return t + ch.f.rough * 0.3;
}
function moveScoreTop(d) { d = Math.abs(d); return d === 0 ? 0 : d <= 2 ? 1 : d <= 4 ? 0.5 : d <= 7 ? 0 : -1; }
function moveScoreBass(d) { d = Math.abs(d); return d === 0 ? -0.5 : d <= 2 ? 1 : d <= 4 ? 0.5 : d === 5 || d === 7 ? 0.8 : d === 6 ? -0.5 : d <= 9 ? 0.2 : 0; }
function features(chs, st) {
  const n = chs.length, nx = i => chs[(i + 1) % n];
  const labels = chs.map(c => c.label);
  const s = labels.map((l, i) => surprisal(l, labels[(i + 1) % n], st));
  const lp = labels.map((l, i) => Math.log2(tp(l, labels[(i + 1) % n], st)));
  const hi = s.map(x => x > 3.3);
  const nh = hi.filter(Boolean).length;
  let surp = nh === 1 ? 1 : nh === 2 ? 0.4 : nh === 0 ? 0 : -0.5;
  hi.forEach((h, i) => { if (h && s[(i + 1) % n] < 2.4) surp += 0.3 / Math.max(1, nh); });
  const tops = chs.map(c => c.top), basses = chs.map(c => c.bass);
  const tm = tops.map((t, i) => tops[(i + 1) % n] - t), bm = basses.map((b, i) => basses[(i + 1) % n] - b);
  const staticTops = tm.filter(d => d === 0).length;
  let melody = mean(tm.map(moveScoreTop));
  const range = Math.max(...tops) - Math.min(...tops);
  if (range >= 3 && range <= 7) melody += 0.3; else if (range === 2) melody += 0.1;
  /* back-and-forth on two notes is not a tune */
  const inner = tm.slice(0, n - 1);
  const flips = inner.slice(1).filter((d, i) => d && inner[i] && Math.sign(d) !== Math.sign(inner[i])).length;
  if (flips >= n - 2 && new Set(tops).size <= 2) melody -= 0.7;
  else if (flips >= n - 2) melody -= 0.25;
  const peak = tops.indexOf(Math.max(...tops));
  if (peak > 0 && peak < n - 1) melody += 0.15; /* arch */
  if (tops[0] > tops[n - 1] && staticTops < 2) melody += 0.1; /* falling line */
  const contrary = tm.filter((d, i) => d && bm[i] && Math.sign(d) !== Math.sign(bm[i])).length / n;
  /* suspension: a note held into the next chord, clashing there, then stepping down */
  let susp = 0;
  for (let i = 0; i < n; i++) {
    const A = chs[i], B = nx(i), Cc = chs[(i + 2) % n];
    for (const m of B.sorted.slice(1)) {
      if (!A.sorted.includes(m)) continue;
      const iv = pc(m - B.root);
      if (![2, 5].includes(iv)) continue;
      if (!B.sorted.some(x => x !== m && Math.abs(x - m) <= 2)) continue;
      if (!Cc.sorted.includes(m) && (Cc.sorted.includes(m - 1) || Cc.sorted.includes(m - 2))) { susp = 1; break; }
    }
  }
  const common = mean(chs.map((c, i) => { const B = nx(i); const k = c.sorted.filter(m => B.sorted.includes(m)).length; return k === 0 ? 0 : k >= Math.min(c.nStr, B.nStr) ? 0.3 : 1; }));
  const ten = chs.map(chordTension);
  const pos = chs.map(c => c.minF);
  const cq = chs.map(c => chordScore(c, st));
  const sameBass = new Set(basses).size === 1;
  return {
    expect: clamp(mean(lp.map(x => (x + 3.5) / 2.5)), -1.2, 1),
    surp,
    novel: clamp(mean(s) / 4, 0, 1.5),
    vl: mean(chs.map((c, i) => upperDist(c, nx(i)))) / 6,
    roof: staticTops >= n ? 1 : staticTops >= n - 1 ? 0.5 : 0,
    melody,
    bass: sameBass ? 0 : mean(bm.map(moveScoreBass)),
    bdist: (new Set(basses.map(pc)).size - 1) / (n - 1),
    contrary,
    susp,
    common,
    tension: clamp(((ten[n - 2] + ten[n - 1]) - (ten[0] + ten[1])) / 2, -1, 1),
    pull: clamp((lp[n - 1] + 3.5) / 2.5, -1, 1) + (Math.abs(bm[n - 1]) <= 2 || [5, 7].includes(Math.abs(bm[n - 1])) ? 0.3 : 0),
    hand: mean(pos.map((p, i) => Math.abs(pos[(i + 1) % n] - p))) / 5,
    borrow: chs.filter(c => c.borrowed).length,
    minor: chs.filter(c => MINOR_LABELS[c.label]).length / n,
    chordQ: mean(cq),
    minQ: Math.min(...cq),
    variety: new Set(chs.map(c => c.suf)).size / n,
    power: mean(chs.map(c => c.f.full)),
    pedal: sameBass ? 1 : 0,
    high: clamp((mean(tops) - 62) / 12, -1, 1.5),
    tonic: labels.some(l => l === 'I' || l === 'i') ? 1 : 0
  };
}
function scoreLoop(chs, st, ov) {
  const f = features(chs, st);
  let s = 0;
  for (const k in W0) s += (wget(st, k) + ((ov && ov[k]) || 0)) * f[k];
  if (f.borrow > 1) s -= 5;
  return { s, f };
}

/* ---------- plans (chord roots) ---------- */
const MOODS = {
  any: { start: { I: 1, vi: 1, IV: 1, ii: 0.4, iii: 0.3, V: 0.3 }, W: {}, C: {} },
  sad: { start: { vi: 2.2, ii: 0.6, iii: 0.6, IV: 1, I: 0.5 }, W: { minor: 0.9, tonic: -0.2 }, C: {} },
  bittersweet: { start: { IV: 1.5, I: 1, vi: 1.2 }, W: { minor: 0.3 }, C: { ext: 0.15 } },
  bright: { start: { I: 2, IV: 1.2, V: 0.4 }, W: { minor: -0.7, tonic: 0.3 }, C: { third: 0.2 } },
  dreamy: { start: { IV: 1.2, I: 1, vi: 1, ii: 0.5 }, W: { vl: -0.2 }, C: { open: 0.35, ext: 0.35, rub: 0.1 } },
  dark: { start: { vi: 1.5, iv: 0.4, iii: 0.6 }, W: { minor: 0.9, borrow: 0.6 }, C: { rough: 0.1 } }
};
const SCHEMAS = [
  'vi IV I V', 'I V vi IV', 'IV V vi I', 'I vi IV V', 'vi V IV V', 'IV I V vi', 'I iii vi IV', 'IV iii vi I', 'I iii IV iv',
  'vi IV ii V', 'I bVII IV I', 'I II IV I', 'IV V iii vi', 'vi I IV V', 'I IV vi V', 'ii IV I V', 'vi iii IV I', 'IV ii vi iii',
  'I vi ii V', 'vi IV I iii', 'IV iv I vi', 'I bVI bVII I', 'vi bVII I IV', 'I III IV iv', 'IV I ii V', 'ii V vi IV'
];
function rnd(seed) { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296; }
function pick(r, weights) {
  const ks = Object.keys(weights).filter(k => weights[k] > 0);
  const tot = ks.reduce((a, k) => a + weights[k], 0);
  let x = r() * tot;
  for (const k of ks) { x -= weights[k]; if (x <= 0) return k; }
  return ks[ks.length - 1];
}
function samplePlans(r, mood, avail, st, count, wantBorrow, len) {
  const out = new Map();
  const M = MOODS[mood] || MOODS.any;
  for (let t = 0; t < count * 6 && out.size < count; t++) {
    const seq = [];
    const st0 = {}; for (const k in M.start) if (avail.has(k)) st0[k] = M.start[k];
    seq.push(pick(r, st0));
    for (let i = 1; i < len; i++) {
      const prev = seq[i - 1], w = {};
      avail.forEach(b => {
        if (b === prev) return;
        if (i === len - 1 && b === seq[0]) return;
        if (isBorrowed(b) && seq.some(isBorrowed)) return;
        let p = tp(prev, b, st);
        if (isBorrowed(b)) p *= wantBorrow ? 4 : 0.5;
        w[b] = Math.pow(p, 0.8);
      });
      if (!Object.keys(w).length) break;
      seq.push(pick(r, w));
    }
    if (seq.length !== len || new Set(seq).size < Math.min(3, len)) continue;
    if (wantBorrow && !seq.some(isBorrowed)) continue;
    out.set(seq.join(' '), seq);
  }
  return [...out.values()];
}
function planScore(seq, st, mood) {
  const n = seq.length;
  const s = seq.map((l, i) => surprisal(l, seq[(i + 1) % n], st));
  const lp = s.map(x => -x);
  const hi = s.filter(x => x > 3.3).length;
  let v = wget(st, 'expect') * mean(lp.map(x => (x + 3.5) / 2.5)) + wget(st, 'surp') * (hi === 1 ? 1 : hi === 2 ? 0.4 : hi === 0 ? 0 : -0.5) + wget(st, 'novel') * clamp(mean(s) / 4, 0, 1.5);
  const M = MOODS[mood] || MOODS.any;
  v += (wget(st, 'minor') + (M.W.minor || 0)) * seq.filter(l => MINOR_LABELS[l]).length / n;
  v += (wget(st, 'borrow') + (M.W.borrow || 0)) * seq.filter(isBorrowed).length;
  v -= 0.5 * (n - new Set(seq).size); /* a repeated chord root in a short loop wastes a slot */
  return v;
}

/* ---------- voicing search ---------- */
function stratFilter(strat, T) {
  if (strat === 'strum') return c => c.nStr >= 5 && c.bass <= T[0] + 9;
  if (strat === 'high') return c => c.minF >= 4 && c.open >= 2;
  if (strat === 'walk') return c => c.nStr >= 4;
  return null;
}
function stratW(strat) {
  return {
    melody: { melody: 1.2, roof: -1, contrary: 0.2 },
    walk: { bass: 1.2, bdist: 0.6, contrary: 0.3 },
    pedal: { melody: 0.8, vl: -0.3 },
    strum: { power: 0.8, hand: -0.2 },
    schema: {},
    colour: { borrow: 1.2 },
    high: { melody: 0.4 }
  }[strat] || {};
}
function pairScore(a, b, st, ov) {
  const w = k => wget(st, k) + ((ov && ov[k]) || 0);
  let s = w('vl') * upperDist(a, b) / 6;
  s += w('melody') * moveScoreTop(b.top - a.top) / 4;
  s += w('bass') * moveScoreBass(b.bass - a.bass) / 4;
  s += w('hand') * Math.abs(b.minF - a.minF) / 20;
  const k = a.sorted.filter(m => b.sorted.includes(m)).length;
  s += w('common') * (k === 0 ? 0 : k >= Math.min(a.nStr, b.nStr) ? 0.3 : 1) / 4;
  return s;
}
function voice(plan, ctx, o) {
  const { pools, st, T } = ctx;
  o = o || {};
  const ov = Object.assign({}, o.ov || {});
  const filt = stratFilter(o.strat, T);
  const K = o.K || 28, B = o.B || 70;
  const cand = plan.map((l, i) => {
    if (o.lock && o.lock[i]) return [o.lock[i]];
    let pool = pools[l] || [];
    if (filt) { const f = pool.filter(filt); if (f.length >= 3) pool = f; }
    if (o.pedalBass != null) { const f = pool.filter(c => c.bass === o.pedalBass); pool = f; }
    if (o.avoid && o.avoid[i]) pool = pool.filter(c => !o.avoid[i].has(c.sig));
    const cx = (o.chordBias && o.chordBias[i]) || o.chordAll || null;
    return pool.map(c => ({ c, s: chordScore(c, st, cx) })).sort((a, b) => b.s - a.s).slice(0, K);
  });
  if (cand.some(x => !x.length)) return [];
  let beam = cand[0].map(x => x.c ? { chs: [x.c], s: x.s } : { chs: [x], s: 0 });
  for (let i = 1; i < plan.length; i++) {
    const next = [];
    for (const b of beam) for (const x of cand[i]) {
      const c = x.c || x, cs = x.c ? x.s : 0;
      if (b.chs.some(p => p.sig === c.sig)) continue;
      next.push({ chs: b.chs.concat([c]), s: b.s + cs * 0.5 + pairScore(b.chs[i - 1], c, st, ov) });
    }
    next.sort((a, b) => b.s - a.s);
    beam = next.slice(0, B);
  }
  return beam.map(b => { const r = scoreLoop(b.chs, st, ov); return { chs: b.chs, s: r.s, f: r.f }; }).sort((a, b) => b.s - a.s);
}

/* ---------- context ---------- */
function context(tuning, key, st) {
  const all = enumerate(tuning, key);
  const pools = {};
  all.forEach(c => { (pools[c.label] = pools[c.label] || []).push(c); });
  return { tuning, key, T: tuning.notes, st, all, pools, avail: new Set(Object.keys(pools)) };
}
function chordFromShape(ctx, shape) {
  const fr = typeof shape === 'string' ? parseShape(shape) : shape;
  const k = shapeText(fr);
  const hit = ctx.all.find(c => c.shape === k);
  if (hit) return hit;
  const mids = fr.map((f, s) => f == null ? null : ctx.T[s] + f);
  const ms = mids.filter(m => m != null);
  const id = identify(ms);
  if (!id) return null;
  return describe(fr, mids, id, frameTonic(ctx.key), fingersNeeded(fr));
}

/* ---------- batch ---------- */
function stratOrder(st, r) {
  const ks = Object.keys(STRATS);
  return ks.map(k => ({ k, v: ((st.strat && st.strat[k]) || 0) + r() * 1.2 })).sort((a, b) => b.v - a.v).map(x => x.k);
}
function generate(ctx, o) {
  o = o || {};
  const st = ctx.st, mood = o.mood || 'any', count = o.count || 6, len = o.len || 4;
  const r = rnd(o.seed || (Date.now() & 0xffffffff));
  const M = MOODS[mood] || MOODS.any;
  const order = stratOrder(st, r);
  const results = [];
  const usedPlans = new Set(o.avoidPlans || []);
  const usedShapes = new Map();
  (o.avoidShapes || []).forEach(s => usedShapes.set(s, 1));
  let si = 0;
  for (let guard = 0; results.length < count && guard < count * 3; guard++) {
    const strat = order[si++ % order.length];
    let plans;
    if (strat === 'schema') plans = SCHEMAS.map(s => s.split(' ')).filter(p => p.length === len && p.every(l => ctx.avail.has(l)));
    else plans = samplePlans(r, mood, ctx.avail, st, 50, strat === 'colour', len);
    plans = plans.filter(p => !usedPlans.has(p.join(' ')));
    if (!plans.length) continue;
    plans = plans.map(p => ({ p, v: planScore(p, st, mood) + r() * 0.6 })).sort((a, b) => b.v - a.v).slice(0, strat === 'schema' ? 6 : 8);
    const ov = Object.assign({}, M.W, stratW(strat));
    let best = null;
    for (const { p } of plans) {
      let opts = { strat, ov, chordAll: M.C };
      if (strat === 'pedal') {
        const pb = ctx.T[0];
        if (![0, 7].includes(pc(pb - frameTonic(ctx.key))) && !(ctx.key.minor && pc(pb - ctx.key.tonic) === 0)) continue;
        opts.pedalBass = pb; opts.ov = Object.assign({}, ov, { bass: -wget(st, 'bass'), bdist: -wget(st, 'bdist'), pedal: 1.5 });
      }
      const v = voice(p, ctx, opts);
      for (const cand of v.slice(0, 12)) {
        const shared = cand.chs.filter(c => usedShapes.has(c.sig)).length;
        const s = cand.s - shared * 0.9 + ((st.strat && st.strat[strat]) || 0) * 0.1;
        if (!best || s > best.s) best = Object.assign({}, cand, { s, plan: p, strat });
      }
    }
    if (!best) continue;
    usedPlans.add(best.plan.join(' '));
    best.chs.forEach(c => usedShapes.set(c.sig, 1));
    results.push(best);
  }
  return results.map(x => pack(x, ctx, mood));
}
function pack(x, ctx, mood) {
  return { strat: x.strat, mood, plan: x.plan || x.chs.map(c => c.label), shapes: x.chs.map(c => c.shape), names: x.chs.map(c => c.name), score: +x.s.toFixed(3), f: roundF(x.f), why: explain(x.chs, ctx, x.strat, x.f) };
}
const roundF = f => { const o = {}; for (const k in f) o[k] = +(+f[k]).toFixed(3); return o; };

/* ---------- explanations (plain language) ---------- */
function listNotes(ms, key) { return ms.map(m => noteName(m, useFlats(key))).join(', '); }
function explain(chs, ctx, strat, f) {
  const key = ctx.key, n = chs.length;
  f = f || features(chs, ctx.st);
  const out = [];
  out.push(`${STRATS[strat] ? STRATS[strat].name + '. ' : ''}In ${keyLabel(key)}: ${chs.map(c => displayLabel(c.label, key)).join(' ')}.`);
  const tops = chs.map(c => c.top), basses = chs.map(c => c.bass);
  const tm = tops.map((t, i) => tops[(i + 1) % n] - t);
  if (f.roof >= 1) out.push(`The top note stays on ${noteName(tops[0], useFlats(key))} the whole time, so the tune is in the lower strings.`);
  else {
    const inner = tm.slice(0, n - 1);
    const steps = inner.filter(d => d && Math.abs(d) <= 2).length;
    const flips = inner.slice(1).filter((d, i) => d && inner[i] && Math.sign(d) !== Math.sign(inner[i])).length;
    const zig = flips >= n - 2;
    const dir = zig ? 'rocks back and forth' : tops[n - 1] < tops[0] ? 'falls' : tops[n - 1] > tops[0] ? 'climbs' : 'moves';
    out.push(`The top note ${dir}: ${listNotes(tops, key)}${steps >= 2 && !zig ? ', mostly by step, so it sings like a melody' : ''}.`);
  }
  if (f.pedal) out.push(`${noteName(basses[0], useFlats(key))} rings in the bass under every chord.`);
  else {
    const bsteps = basses.map((b, i) => Math.abs(basses[(i + 1) % n] - b)).slice(0, n - 1).filter(d => d && d <= 2).length;
    out.push(`Bass: ${listNotes(basses, key)}${bsteps >= 2 ? ', walking by step' : ''}.`);
  }
  const labels = chs.map(c => c.label);
  const s = labels.map((l, i) => surprisal(l, labels[(i + 1) % n], ctx.st));
  let mx = 0; s.forEach((v, i) => { if (v > s[mx]) mx = i; });
  if (s[mx] > 3.3) {
    const a0 = labels[mx], b0 = labels[(mx + 1) % n];
    const u0 = LABELS.filter(x => x !== a0 && ctx.avail.has(x)).sort((x, y) => tp(a0, y) - tp(a0, x))[0];
    const a = displayLabel(a0, key), b = displayLabel(b0, key), usual = displayLabel(u0, key);
    const to = (mx + 1) % n;
    out.push(to === 0 ? `The surprise is the jump from chord ${n} back to chord 1 (${a} to ${b}); songs usually go ${a} to ${usual}.`
      : `The surprise is chord ${to + 1}: after the ${a} chord songs usually go to ${usual}, this goes to ${b}${s[to] < 2.6 ? ', and the next chord makes sense of it' : ''}.`);
  } else out.push('Every change is one you hear in real songs, so it sounds familiar.');
  chs.forEach((c, i) => { if (c.borrowed) out.push(`Chord ${i + 1} (${c.name}) borrows ${c.outs.map(o => pname(o + frameTonic(key), key)).join(' and ')} from outside the key: that is the darker colour.`); });
  if (f.susp) out.push('One note hangs over a chord change and clashes, then steps down to settle. That lean-and-release is the moment that tends to hit hardest.');
  const rubs = chs.map((c, i) => c.f.rub >= 1 ? i + 1 : 0).filter(Boolean);
  if (rubs.length) out.push(`Chord${rubs.length > 1 ? 's' : ''} ${rubs.length > 1 ? rubs.slice(0, -1).join(', ') + ' and ' + rubs[rubs.length - 1] : rubs[0]} put${rubs.length > 1 ? '' : 's'} two notes a half step apart over the bass (the rub you liked in DAEAC#E).`);
  if (f.tension > 0.25) out.push('It gets tenser toward the end, so the loop pulls back to the start.');
  return out.join(' ');
}

/* ---------- critique parsing ---------- */
const NUMW = { first: 0, '1st': 0, one: 0, opening: 0, second: 1, '2nd': 1, two: 1, third: 2, '3rd': 2, three: 2, fourth: 3, '4th': 3, four: 3, fifth: 4, '5th': 4, five: 4, sixth: 5, '6th': 5, six: 5, seventh: 6, eighth: 7 };
/* word: [aspect, pole, kind] kind: b = complaint word, g = praise word, n = neutral */
const WORDS = {};
const addW = (aspect, pole, kind, list) => list.split(',').forEach(w => WORDS[w.trim()] = [aspect, pole, kind]);
addW('power', 1, 'g', 'powerful,strong,stronger,heavy,heavier,full,fuller,big,bigger,punchy,punchier,punch,impact,weight,weighty,thick,thicker,loud,louder,massive,huge,fat,fatter,hard hitting,hit harder,beefy,meaty,power,energy,energetic');
addW('power', -1, 'b', 'weak,weaker,thin,thinner,empty,small,flimsy,wimpy,lame,quiet,underwhelming,flat');
addW('bright', 1, 'n', 'happy,happier,bright,brighter,uplifting,hopeful,cheerful,sunny,major,positive,lighter');
addW('bright', -1, 'n', 'sad,sadder,dark,darker,gloomy,depressing,melancholy,melancholic,minor,emo,moody,somber,sombre,emotional,heartbreaking,haunting,grim,bleak');
addW('surprise', 1, 'g', 'interesting,surprising,unexpected,unpredictable,adventurous,exciting,creative,unique,original,spicy,spicier,fresh,twist');
addW('surprise', -1, 'b', 'boring,predictable,generic,bland,plain,basic,safe,cliche,cliché,obvious,vanilla,dull,meh,forgettable,standard,normal,cheesy');
addW('surprise', 1, 'b', 'weird,random,strange,odd,wrong,chaotic,confusing,out of place,off,doesn\'t fit,does not fit,unnatural,forced');
addW('rough', 1, 'b', 'dissonant,harsh,clashing,clash,clashes,clashy,sour,grating,rough,crunchy,abrasive,ugly,unpleasant,out of tune,off key');
addW('rough', -1, 'g', 'sweet,sweeter,consonant,pure,soft,softer,gentle,gentler');
addW('mud', 1, 'b', 'muddy,murky,boomy,cloudy,unclear,mushy,muffled,messy');
addW('mud', -1, 'g', 'clear,clearer,clean,cleaner,crisp,crisper');
addW('motion', 1, 'b', 'jumpy,jarring,abrupt,disconnected,choppy,jumps,jump,leap,sudden,all over the place');
addW('motion', -1, 'g', 'smooth,smoother,flowing,flows,connected,seamless');
addW('motion', -1, 'b', 'static,samey,same,similar,repetitive,monotone,monotonous,stuck,doesn\'t move,does not move,nothing happens,doesn\'t go anywhere,goes nowhere,stagnant,one note');
addW('resolve', 1, 'g', 'resolve,resolves,resolved,resolution,home,finished,complete,lands,landing,land,leads back,loops back,lead back,loop back,connects,satisfying,closure,cadence,payoff,pay off,release');
addW('resolve', -1, 'b', 'unresolved,unfinished,hanging,incomplete,unsatisfying,anticlimactic');
addW('dreamy', 1, 'n', 'dreamy,dreamier,floaty,floatier,airy,atmospheric,ethereal,spacey,spacious,open,ringing,shimmery,shimmer,ambient,lush,lusher,pretty,prettier,twinkly,sparkly,warm,warmer');
addW('colour', 1, 'n', 'jazzy,jazzier,colorful,colourful,rich,richer,complex,fancy,fancier,sophisticated,colour,color,extended');
addW('high', 1, 'n', 'high,higher,up the neck,shrill,squeaky,tinny');
addW('high', -1, 'n', 'low,lower,deep,deeper,bassy,bassier,down the neck');
addW('melody', 1, 'n', 'melody,melodic,tune,top note,top line,sing,singing,singable,catchy,hook');
addW('hard', 1, 'b', 'hard,difficult,awkward,stretch,stretchy,impossible,uncomfortable,hurts,unplayable,tricky');
addW('hard', -1, 'g', 'easy,easier,comfortable,playable,simpler');
const GOOD = 'good,great,love,like,likes,loved,nice,beautiful,perfect,amazing,awesome,sick,fire,gorgeous,lovely,cool,solid,banger,works,working,keep,best,favorite,favourite,dope,incredible,stunning,fine,ok,okay,decent,sweet'.split(',');
const BAD = 'bad,hate,sucks,suck,terrible,awful,trash,garbage,dislike,horrible,worst,cringe,annoying,lame,not it,nah'.split(',');
const CHANGE = 'change,replace,swap,different,remove,get rid,switch,fix,another,other'.split(',');
const NEG = ['not', "isn't", 'isnt', "doesn't", 'doesnt', "don't", 'dont', 'no', 'never', 'lacks', 'lacking', "wasn't", "aren't", "ain't", 'without', 'hardly', 'barely', 'nothing'];
const MORE = ['more', 'needs', 'need', 'should', 'make', 'want', 'wanna', 'could', 'add', 'bit', 'little', 'extra', 'go', 'try', 'needed'];
const LESS = ['less', 'fewer', 'tone down', 'reduce'];
const TOO = ['too', 'overly', 'way', 'so'];
function tokens(s) { return s.toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9#'\s]/g, ' ').split(/\s+/).filter(Boolean); }
function findTargets(clause, n, names) {
  const t = clause.toLowerCase().replace(/[’']/g, "'");
  const out = new Set();
  const rx = /\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th|sixth|6th|seventh|eighth|one|two|three|four|five|six|opening)\b\s*(chord|one|1|bar|shape)?/g;
  let m;
  const ordinals = [];
  while ((m = rx.exec(t))) ordinals.push(m);
  for (const o of ordinals) {
    const w = o[1];
    const isNumWord = ['one', 'two', 'three', 'four', 'five', 'six'].includes(w);
    if (isNumWord) {
      /* "chord one", "number four"; skip "one of", "the one" and counts like "two chords" */
      const before = t.slice(Math.max(0, o.index - 10), o.index);
      if (!/(chord|number|no\.?)\s*$/.test(before)) continue;
    }
    const v = NUMW[w];
    if (v != null && v < n) out.add(v);
  }
  let k; const rn = /\bchord\s*(\d)\b|\b#\s*(\d)\b|\bnumber\s*(\d)\b/g;
  while ((k = rn.exec(t))) { const v = +(k[1] || k[2] || k[3]) - 1; if (v >= 0 && v < n) out.add(v); }
  if (/\b(last|final|ending|end|closing)\b/.test(t)) {
    if (/\blast two\b|\bfinal two\b/.test(t)) { out.add(n - 2); out.add(n - 1); } else out.add(n - 1);
  }
  if (/\bfirst two\b/.test(t)) { out.add(0); out.add(1); }
  if (/\bmiddle\b/.test(t)) { for (let i = 1; i < n - 1; i++) out.add(i); }
  if (/\b(start|beginning|intro)\b/.test(t) && !/\b(back|to|into)( the)? (start|beginning)\b/.test(t)) out.add(0);
  /* chord names: "the G", "B minor", "Bm7", "the A chord" */
  const raw = clause.replace(/[’']/g, "'");
  const rx2 = /\b([A-G])(#|b| sharp| flat)?(m(?![a-z])|maj7|m7|7|sus2|sus4|add9| minor| major)?(?:\s*(chord))?(?=[^a-z]|$)/g;
  let c;
  while ((c = rx2.exec(raw))) {
    if (!c[2] && !c[3] && !c[4]) { const pre = raw.slice(Math.max(0, c.index - 4), c.index).toLowerCase(); if (!/the\s$/.test(pre)) continue; }
    if (c[1] === 'A' && !c[2] && !c[3] && !c[4]) continue;
    let p = NAMES.indexOf(c[1]); if (c[2] && /#|sharp/.test(c[2])) p++; if (c[2] && /b|flat/.test(c[2])) p--;
    const minor = c[3] && /m(?!aj)|minor/.test(c[3]);
    names.forEach((nm, i) => {
      const mm = nm.match(/^([A-G][#b]?)(m(?!aj))?/);
      if (!mm) return;
      let q = NAMES.indexOf(mm[1][0]); if (mm[1][1] === '#') q++; if (mm[1][1] === 'b') q--;
      if (pc(q) === pc(p) && (!c[3] || !!mm[2] === !!minor)) out.add(i);
    });
  }
  return [...out].sort((a, b) => a - b);
}
function parseCritique(text, n, names) {
  const clauses = String(text || '').split(/[.,;!?\n]+|\bbut\b|\bhowever\b|\balthough\b|\bthough\b|\bexcept\b|\band (?=the |it |its |it's |that |make |change |keep )|\bthen\b/i).map(s => s.trim()).filter(Boolean);
  const res = { clauses: [], keep: new Set(), change: new Set(), aspects: {}, chordAspects: {}, sentiment: 0, bass: 0 };
  let lastTg = [];
  for (const cl of clauses) {
    let tg = findTargets(cl, n, names || []);
    const low = cl.toLowerCase();
    if (!tg.length && /^(it|it's|its|that|that's|which|this one|this)\b/.test(low)) tg = lastTg.slice();
    if (!tg.length && /\b(the rest|the others|other ones|other chords|everything else|the other)\b/.test(low)) tg = [...Array(n).keys()].filter(i => !res.keep.has(i));
    if (tg.length) lastTg = tg;
    const tk = tokens(cl);
    const joined = ' ' + tk.join(' ') + ' ';
    const asp = {};
    let sent = 0;
    const found = [];
    /* phrases first, then single words */
    Object.keys(WORDS).filter(w => w.includes(' ')).forEach(w => { const i = joined.indexOf(' ' + w + ' '); if (i >= 0) found.push({ w, at: joined.slice(0, i).split(' ').length - 1 }); });
    tk.forEach((w, i) => { if (WORDS[w] && !found.some(f => f.w.split(' ').includes(w))) found.push({ w, at: i }); });
    for (const { w, at } of found) {
      const [a, pole, kind] = WORDS[w];
      const pre = tk.slice(Math.max(0, at - 4), at);
      const post = tk.slice(at + 1, at + 3);
      const neg = pre.some(x => NEG.includes(x) || /n't$/.test(x));
      const too = pre.some(x => TOO.includes(x));
      const more = pre.some(x => MORE.includes(x)) || /er$/.test(w) && kind !== 'b' || post.includes('enough') && neg;
      const less = pre.some(x => LESS.includes(x));
      let want = 0;
      if (too) want = -pole;
      else if (less) want = -pole;
      else if (neg && kind === 'b') { want = 0; sent += 0.3; }
      else if (neg) want = pole;
      else if (more) want = pole;
      else if (kind === 'b') want = -pole;
      else if (kind === 'g') { sent += 0.5; want = 0; }
      else want = 0.35 * pole; /* neutral mood words said plainly: a gentle nudge */
      if (a === 'motion' && want) { asp.motion = (asp.motion || 0) + want; continue; }
      if (want) asp[a] = (asp[a] || 0) + want;
    }
    tk.forEach((w, i) => {
      const neg = tk.slice(Math.max(0, i - 3), i).some(x => NEG.includes(x) || /n't$/.test(x));
      if (GOOD.includes(w) && !WORDS[w]) sent += neg ? -1 : 1;
      if (BAD.includes(w)) sent += neg ? 0.5 : -1;
    });
    if (/\bnot (good|great|it|working)\b|\bdoesn'?t work\b|\bdon'?t like\b|\bnot a fan\b|\bdo not like\b/.test(joined)) sent -= 1.5;
    const wantsChange = tk.some(w => CHANGE.includes(w));
    if (/\bbass\b/.test(joined)) {
      res.bass += (Object.keys(asp).length ? 1 : 0) + (sent < 0 ? 1 : 0);
      if (asp.surprise > 0 || asp.motion > 0) { asp.bassmove = (asp.surprise || 0) + (asp.motion || 0); delete asp.surprise; delete asp.motion; }
      if (asp.power) { asp.bassweight = asp.power; delete asp.power; }
    }
    if (tg.length) {
      if (Object.keys(asp).length || sent < 0 || wantsChange) tg.forEach(i => { res.change.add(i); res.chordAspects[i] = Object.assign({}, res.chordAspects[i] || {}); for (const a in asp) res.chordAspects[i][a] = (res.chordAspects[i][a] || 0) + asp[a]; });
      else if (sent > 0 || /\bkeep\b/.test(joined)) tg.forEach(i => res.keep.add(i));
    } else {
      for (const a in asp) res.aspects[a] = (res.aspects[a] || 0) + asp[a];
      res.sentiment += sent;
    }
    res.clauses.push({ text: cl, targets: tg, aspects: asp, sentiment: sent });
  }
  res.keep.forEach(i => { if (res.change.has(i)) res.keep.delete(i); });
  for (const a in res.aspects) res.aspects[a] = clamp(res.aspects[a], -1.5, 1.5);
  for (const i in res.chordAspects) for (const a in res.chordAspects[i]) res.chordAspects[i][a] = clamp(res.chordAspects[i][a], -1.5, 1.5);
  res.keep = [...res.keep]; res.change = [...res.change];
  return res;
}
const ASPECT_TEXT = {
  power: ['more power', 'less weight'], bright: ['brighter', 'sadder'], surprise: ['more surprise', 'less strange'],
  rough: ['more clash', 'less clash'], mud: ['muddier', 'clearer low end'], motion: ['more movement', 'smoother'],
  resolve: ['more resolved', 'less resolved'], dreamy: ['dreamier', 'less dreamy'], colour: ['more colour', 'plainer'],
  high: ['higher', 'lower'], melody: ['more melody', 'less melody'], hard: ['harder to play', 'easier to play'],
  bassmove: ['a bass that moves more', 'a stiller bass'], bassweight: ['a heavier bass', 'a lighter bass']
};
function heardText(p, n) {
  const parts = [];
  const asp = o => Object.keys(o).filter(a => o[a] && ASPECT_TEXT[a]).map(a => ASPECT_TEXT[a][o[a] > 0 ? 0 : 1]);
  p.change.forEach(i => { const a = asp(p.chordAspects[i] || {}); parts.push(`chord ${i + 1}: ${a.length ? a.join(', ') : 'change it'}`); });
  const g = asp(p.aspects);
  if (g.length) parts.push((p.change.length ? 'whole loop: ' : '') + g.join(', '));
  if (p.keep.length) parts.push('keep chord' + (p.keep.length > 1 ? 's ' : ' ') + p.keep.map(i => i + 1).join(' and '));
  if (!parts.length) parts.push(p.sentiment > 0 ? 'you like it' : p.sentiment < 0 ? 'you don\'t like it, try something else' : 'try another version');
  else if (p.sentiment > 0.5 && !p.change.length) parts.push('you like it');
  return parts.join('; ');
}

/* aspect -> weight changes (direction +1 = the user wants more of the aspect) */
const ASPECT_W = {
  power: { W: { power: 0.6 }, C: { full: 0.6, low: 0.6, rootpos: 0.3, rub: -0.3, rough: -0.2, third: 0.2 } },
  bright: { W: { minor: -1, borrow: -0.3, tonic: 0.3 }, C: { third: 0.1 } },
  surprise: { W: { novel: 1.2, surp: 0.3, expect: -0.6, borrow: 0.3 }, C: {} },
  rough: { W: {}, C: { rough: 0.6, rub: 0.5 } },
  mud: { W: {}, C: { mud: 0.8, low: 0.2 } },
  motion: { W: { vl: 0.5, roof: -0.5, melody: 0.2, common: -0.3, hand: 0.1 }, C: {} },
  resolve: { W: { pull: 0.7, tonic: 0.4, tension: 0.3 }, C: { third: 0.2, rootpos: 0.2 } },
  dreamy: { W: { vl: -0.1 }, C: { open: 0.6, ext: 0.5, rub: 0.2, third: -0.2 } },
  colour: { W: { variety: 0.2 }, C: { ext: 0.8, rub: 0.2 } },
  high: { W: { high: 0.7 }, C: { height: 0.4, low: -0.3 } },
  melody: { W: { melody: 0.7, roof: -0.6 }, C: {} },
  hard: { W: { hand: -0.4 }, C: { fingers: -0.6, stretch: -0.6, height: -0.2 } },
  bassmove: { W: { bass: 0.8, bdist: 0.6, pedal: -0.6, contrary: 0.2 }, C: {} },
  bassweight: { W: {}, C: { low: 0.8, gap: 0.3, rootpos: 0.3 } }
};
function aspectOverrides(aspects, scale) {
  const W = {}, C = {};
  for (const a in aspects) {
    const m = ASPECT_W[a]; if (!m) continue;
    for (const k in m.W) W[k] = (W[k] || 0) + m.W[k] * aspects[a] * scale;
    for (const k in m.C) C[k] = (C[k] || 0) + m.C[k] * aspects[a] * scale;
  }
  return { W, C };
}
/* plan-level aspects: which labels fit the wish for a target chord */
function labelBias(label, a, prev, next, st) {
  let s = 0;
  if (a.bright) s += a.bright * (MINOR_LABELS[label] ? -1 : 0.6) + (a.bright < 0 && isBorrowed(label) ? 0.4 : 0);
  if (a.surprise) s += a.surprise * (surprisal(prev, label, st) - 2.5) * 0.4;
  if (a.resolve) s += a.resolve * ((label === 'I' || label === 'i' ? 1 : 0) + Math.log2(tp(label, next, st)) * 0.3 + 0.6);
  if (a.power) s += a.power * ({ I: 0.4, IV: 0.5, V: 0.6, bVII: 0.4, bVI: 0.4 }[label] || 0);
  return s;
}

/* ---------- revision ---------- */
function revise(ctx, loop, text, o) {
  o = o || {};
  const st = ctx.st, n = loop.shapes.length;
  const chs = loop.shapes.map(s => chordFromShape(ctx, s));
  const p = parseCritique(text, n, loop.names || chs.map(c => c && c.name));
  let change = p.change.slice();
  const keep = new Set(p.keep);
  const global = Object.keys(p.aspects).length > 0;
  if (!change.length && !global && p.sentiment > 0 && !o.force) return { parsed: p, heard: heardText(p, n), loop: null, praise: true };
  if (change.length && global) change = [...Array(n).keys()].filter(i => !keep.has(i));
  if (!change.length) {
    if (global || p.sentiment <= 0) change = [...Array(n).keys()].filter(i => !keep.has(i));
    if (!change.length && p.sentiment <= 0) change = [...Array(n).keys()];
  }
  const ovG = aspectOverrides(p.aspects, 1.6);
  const lock = chs.map((c, i) => change.includes(i) ? null : c);
  const avoid = chs.map((c, i) => change.includes(i) ? new Set([c.sig]) : null);
  const chordBias = chs.map((c, i) => {
    const a = Object.assign({}, p.aspects, p.chordAspects[i] || {});
    return aspectOverrides(a, 2.2).C;
  });
  const wOv = Object.assign({}, MOODS[loop.mood] ? MOODS[loop.mood].W : {}, stratW(loop.strat));
  for (const k in ovG.W) wOv[k] = (wOv[k] || 0) + ovG.W[k];
  for (const i of change) { const a = aspectOverrides(p.chordAspects[i] || {}, 1.2).W; for (const k in a) wOv[k] = (wOv[k] || 0) + a[k]; }
  /* plans: keep the roots, or swap the roots of changed chords when the wish is about mood, surprise or ending */
  const plan0 = loop.plan || chs.map(c => c.label);
  const plans = [plan0];
  const fnWish = i => { const a = Object.assign({}, p.aspects, p.chordAspects[i] || {}); return a.bright || a.surprise || a.resolve || (p.sentiment < 0 && !Object.keys(a).length) || (a.power && false); };
  const swappable = change.filter(fnWish);
  if (swappable.length || (change.length && p.sentiment < 0)) {
    const idx = swappable.length ? swappable : change;
    const alts = [];
    const rec = (i, seq) => {
      if (i === idx.length) { alts.push(seq.slice()); return; }
      const pos = idx[i];
      for (const l of ctx.avail) {
        if (l === plan0[pos]) continue;
        const s2 = seq.slice(); s2[pos] = l;
        if (s2[(pos + n - 1) % n] === l || s2[(pos + 1) % n] === l) continue;
        if (s2.filter(isBorrowed).length > 1) continue;
        rec(i + 1, s2);
      }
    };
    const subsets = [];
    idx.forEach((a, i) => { subsets.push([a]); idx.slice(i + 1).forEach(b => subsets.push([a, b])); });
    for (const sub of subsets) { const save = idx.slice(); idx.length = 0; sub.forEach(x => idx.push(x)); rec(0, plan0.slice()); idx.length = 0; save.forEach(x => idx.push(x)); }
    const sc = alts.map(seq => {
      let v = planScore(seq, st, loop.mood);
      seq.forEach((l, i) => { if (l === plan0[i]) return; const a = Object.assign({}, p.aspects, p.chordAspects[i] || {}); v += 1.5 * labelBias(l, a, seq[(i + n - 1) % n], seq[(i + 1) % n], st) - 0.35; });
      return { seq, v };
    }).sort((a, b) => b.v - a.v);
    const seenP = new Set([plan0.join(' ')]);
    sc.forEach(x => { const k = x.seq.join(' '); if (plans.length < 6 && !seenP.has(k)) { seenP.add(k); plans.push(x.seq); } });
  }
  let best = null;
  plans.forEach((plan, pi) => {
    const lk = lock.map((c, i) => c && c.label === plan[i] ? c : null);
    const v = voice(plan, ctx, { strat: loop.strat, ov: wOv, lock: lk, avoid, chordBias, K: 34, B: 90 });
    for (const cand of v.slice(0, 10)) {
      let s = cand.s;
      change.forEach(i => { s += chordScore(cand.chs[i], st, chordBias[i]) * 0.8; });
      if (pi === 0 && (swappable.length || (p.sentiment < 0 && change.length))) s -= 1.2; /* a mood, surprise or ending wish wants new roots */
      if (cand.chs.every((c, i) => c.sig === (chs[i] && chs[i].sig))) s -= 99;
      if (!best || s > best.s) best = Object.assign({}, cand, { s, plan });
    }
  });
  if (!best) return { parsed: p, heard: heardText(p, n), loop: null };
  const changes = describeChanges(chs, best.chs, ctx);
  const packed = pack(Object.assign({}, best, { strat: loop.strat }), ctx, loop.mood);
  packed.changed = changes;
  return { parsed: p, heard: heardText(p, n), loop: packed };
}
function describeChanges(a, b, ctx) {
  const key = ctx.key;
  const out = [];
  b.forEach((c, i) => {
    const o = a[i];
    if (o && o.sig === c.sig) return;
    const bits = [];
    if (!o) { out.push(`Chord ${i + 1} is now ${c.name} (${c.shape}).`); return; }
    if (o.label !== c.label) bits.push(`a different chord root (${displayLabel(o.label, key)} to ${displayLabel(c.label, key)})`);
    if (c.nStr !== o.nStr) bits.push(`${c.nStr} strings instead of ${o.nStr}`);
    if (c.bass !== o.bass) bits.push(`${noteName(c.bass, useFlats(key))} in the bass instead of ${noteName(o.bass, useFlats(key))}`);
    if (c.top !== o.top) bits.push(`${noteName(c.top, useFlats(key))} on top instead of ${noteName(o.top, useFlats(key))}`);
    if (c.f.rub && !o.f.rub) bits.push('a rub added');
    if (!c.f.rub && o.f.rub) bits.push('the rub taken out');
    out.push(`Chord ${i + 1}: ${o.name} (${o.shape}) became ${c.name} (${c.shape})${bits.length ? ', with ' + bits.join(', ') : ''}.`);
  });
  return out.join(' ');
}

/* ---------- learning ---------- */
const LR = 0.2;
function bump(obj, k, d, lim) { obj[k] = clamp((obj[k] || 0) + d, -(lim || 2.5), lim || 2.5); }
function learnFeatures(st, f, sign, lr) {
  for (const k in W0) {
    const m = st.fmean[k] != null ? st.fmean[k] : f[k];
    bump(st.W, k, lr * sign * (f[k] - m));
  }
}
function observe(st, loop) {
  /* running mean of shown loops' features, the baseline for likes and dislikes */
  st.n = (st.n || 0) + 1;
  const a = Math.max(0.05, 1 / st.n);
  for (const k in loop.f) st.fmean[k] = st.fmean[k] == null ? loop.f[k] : st.fmean[k] * (1 - a) + loop.f[k] * a;
}
function learnVerdict(ctx, loop, sign, strength) {
  const st = ctx.st, s = sign * (strength || 1);
  learnFeatures(st, loop.f, s, LR * 1.2);
  bump(st.strat, loop.strat, 0.35 * s, 3);
  const chs = loop.shapes.map(x => chordFromShape(ctx, x)).filter(Boolean);
  chs.forEach(c => { bump(st.shapes, c.sig, 0.5 * s, 3); bump(st.types, typeKey(c), 0.25 * s, 3); });
  const L = loop.plan, n = L.length;
  L.forEach((l, i) => bump(st.trans, l + '>' + L[(i + 1) % n], 0.3 * s, 3));
  logEv(st, { t: Date.now(), k: sign > 0 ? 'like' : 'dislike', s: loop.shapes.join(' '), st: loop.strat });
}
function learnCritique(ctx, loop, parsed, text) {
  const st = ctx.st;
  const chs = loop.shapes.map(x => chordFromShape(ctx, x));
  const apply = (aspects, scale) => {
    const o = aspectOverrides(aspects, scale);
    for (const k in o.W) bump(st.W, k, LR * o.W[k]);
    for (const k in o.C) bump(st.C, k, LR * o.C[k]);
  };
  apply(parsed.aspects, 1);
  for (const i in parsed.chordAspects) apply(parsed.chordAspects[i], 0.6);
  parsed.keep.forEach(i => { const c = chs[i]; if (c) { bump(st.shapes, c.sig, 0.6, 3); bump(st.types, typeKey(c), 0.2, 3); } });
  parsed.change.forEach(i => { const c = chs[i]; if (c) { bump(st.shapes, c.sig, -0.5, 3); bump(st.types, typeKey(c), -0.15, 3); } });
  if (parsed.sentiment) {
    const s = clamp(parsed.sentiment, -1.5, 1.5);
    learnFeatures(st, loop.f, s * 0.6, LR);
    bump(st.strat, loop.strat, 0.15 * s, 3);
  }
  if (parsed.bass) bump(st.W, 'bass', LR * 0.4);
  logEv(st, { t: Date.now(), k: 'critique', x: String(text).slice(0, 300), s: loop.shapes.join(' '), h: heardText(parsed, loop.shapes.length) });
}
function logEv(st, e) { st.log = st.log || []; st.log.push(e); if (st.log.length > 250) st.log.splice(0, st.log.length - 250); }

/* plain-language summary of what changed from the starting weights */
const W_TEXT = {
  expect: 'familiar chord changes', surp: 'one surprising change', novel: 'unusual chord changes overall', vl: 'small moves between chords (more negative = smoother)', roof: 'a top note that never moves (negative = avoid)',
  melody: 'a top note that moves like a tune', bass: 'a bass that walks', bdist: 'a different bass note on every chord', contrary: 'bass and top moving in opposite directions',
  susp: 'a note that hangs over and resolves', common: 'shared notes between chords', tension: 'building tension toward the end', pull: 'the last chord pulling back to the first',
  hand: 'hand jumps along the neck (negative = avoid)', borrow: 'a chord from outside the key', minor: 'minor chords', chordQ: 'chord quality', minQ: 'no weak chord',
  variety: 'different chord types', power: 'full, many-string chords', pedal: 'one bass note under everything', high: 'high top notes', tonic: 'reaching the home chord'
};
const C_TEXT = {
  full: 'many strings', low: 'a low bass', gap: 'a fifth or third just above the bass', rough: 'clashing notes', mud: 'close notes low down (mud)', open: 'open strings ringing',
  rub: 'a half-step rub over a bass', ext: 'extra colour notes (7ths, 9ths)', fingers: 'many fingers (negative = fewer)', stretch: 'wide stretches (negative = avoid)',
  height: 'shapes high on the neck', rootpos: 'the chord root in the bass', third: 'a clear major or minor third', dbl: 'a doubled note'
};
function summary(st) {
  const rows = [];
  for (const k in st.W) if (Math.abs(st.W[k]) >= 0.05) rows.push({ k, d: st.W[k], t: W_TEXT[k] || k, from: W0[k] });
  for (const k in st.C) if (Math.abs(st.C[k]) >= 0.05) rows.push({ k, d: st.C[k], t: C_TEXT[k] || k, from: C0[k] });
  rows.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  const strat = Object.keys(STRATS).map(k => ({ k, name: STRATS[k].name, v: (st.strat && st.strat[k]) || 0 })).sort((a, b) => b.v - a.v);
  return { rows, strat, liked: Object.values(st.shapes).filter(v => v > 0).length, disliked: Object.values(st.shapes).filter(v => v < 0).length, events: (st.log || []).length };
}

const API = {
  displayLabel, pc, NAMES, noteName, keyLabel, guessKey, frameTonic, identify, enumerate, context, generate, revise, parseCritique, heardText,
  learnVerdict, learnCritique, observe, newState, summary, chordFromShape, features, scoreLoop, explain, STRATS, MOODS, LABEL_PLAIN,
  W0, C0, shapeText, parseShape, describeChanges, _internal: { tp, surprisal, CORPUS, TRANS: () => TRANS, voice, planScore, samplePlans }
};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.GEngine = API;
})();
