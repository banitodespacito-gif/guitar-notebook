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
  [0, 'min', 'i', [3, 10, 8]], [7, 'min', 'v', [10, 3]], [2, 'maj', 'II', [6]], [4, 'maj', 'III', [8]], [0, 'maj', 'I', [10]]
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
/* Real songs, read from Hooktheory TheoryTabs and chord charts on 9 Dec 2026 (research/song-devices-and-tunings.txt).
   Minor-key songs are converted to their relative major (i -> vi). Tokens: numeral, then colour (7 = the key's own seventh,
   d7 = dominant seventh, maj7, add9, 9, sus2, sus4, add11, 6, 13), then /3 /5 /7 for the chord tone in the bass. */
const SONGS = [
  ['Adrianne Lenker', 'Anything', 'verse', 'I/5 vi7 IV9', 'bittersweet'], ['Adrianne Lenker', 'Anything', 'chorus', 'vi7 Imaj7/5 IV9', 'bittersweet'],
  ['Adrianne Lenker', 'Come', 'pre-chorus', 'vi V IVmaj7 ii7', 'sad'], ['Adrianne Lenker', 'Donut Seam', 'verse', 'I V/3 vi IV Vadd11', 'bittersweet'],
  ['Adrianne Lenker', 'Donut Seam', 'chorus', 'vi V/3 I IV ii', 'bittersweet'], ['Adrianne Lenker', 'Evol', 'chorus', 'IV ii/5 IV iiisus4', 'dreamy'],
  ['Adrianne Lenker', 'Evol', 'verse', 'I iii/5 ii/5 bVII', 'dreamy'], ['Adrianne Lenker', 'not a lot, just forever', 'verse', 'IV iii vi iii', 'sad'],
  ['Adrianne Lenker', 'not a lot, just forever', 'chorus', 'I vi V IV', 'bittersweet'], ['Adrianne Lenker', 'Ruined', 'verse', 'I vi7 IV V', 'sad'],
  ['Adrianne Lenker', 'Ruined', 'chorus', 'V I vi7 IV', 'sad'], ['Adrianne Lenker', 'Sadness as a Gift', 'verse', 'I vi IV I', 'bittersweet'],
  ['Adrianne Lenker', 'Symbol', 'chorus', 'Vadd11 iiadd11 Iadd9', 'dreamy'], ['Adrianne Lenker', 'Symbol', 'bridge', 'i bVImaj7 Iadd9 V/3', 'dark'],
  ['Adrianne Lenker', 'Zombie Girl', 'chorus', 'I iii v IV', 'sad'],
  ['Big Thief', 'Paul', 'verse', 'I IIId7 viadd9 IV Vd7', 'sad'], ['Big Thief', 'Masterpiece', 'chorus', 'IV I', 'bright'],
  ['Big Thief', 'Not', 'verse', 'IV/5 vi I vi', 'dark'], ['Big Thief', 'Change', 'chorus', 'I IV/5 vi/5 V7/3 IV/5', 'bittersweet'],
  ['Big Thief', 'Simulation Swarm', 'verse', 'I13 IV13 V13 IV13', 'dreamy'], ['Big Thief', 'Simulation Swarm', 'chorus', 'I6 viadd9 V9 IVmaj7', 'dreamy'],
  ['Big Thief', 'Mythological Beauty', 'verse', 'I IV ii IV', 'bittersweet'], ['Big Thief', 'Shark Smile', 'chorus', 'I V/3 ii IV/5', 'bright'],
  ['Big Thief', 'Cattails', 'verse', 'vi V vi IV I', 'bittersweet'], ['Big Thief', 'Cattails', 'chorus', 'IV V vi IV vi', 'sad'],
  ['Big Thief', 'Time Escaping', 'chorus', 'IV/5 I bVIIsus2 I', 'dreamy'], ['Big Thief', 'Forgotten Eyes', 'verse', 'I IVadd9 I7/3 V', 'bright'],
  ['Big Thief', 'Forgotten Eyes', 'chorus', 'I Id7 IVmaj7 I/3 ii7', 'bittersweet'], ['Big Thief', 'Dried Roses', 'verse', 'vi I IV vi IV', 'sad'],
  ['Big Thief', 'Little Things', 'chorus', 'I V vi IVmaj7 V', 'bright'],
  ['Black Country, New Road', 'The Place Where He Inserted the Blade', 'verse', 'I Id7 iv IV iv', 'bittersweet'],
  ['Black Country, New Road', 'The Place Where He Inserted the Blade', 'chorus', 'I iii Id7 IV', 'bittersweet'],
  ['Black Country, New Road', 'The Place Where He Inserted the Blade', 'pre-chorus', 'I iii IV', 'bittersweet'],
  ['Black Country, New Road', 'For the Cold Country', 'verse', 'I vi7 I/5 IV', 'sad'], ['Black Country, New Road', 'Basketball Shoes', 'intro', 'I/7 vi IVsus2', 'sad'],
  ['Black Country, New Road', 'Happy Birthday', 'verse', 'I IV bVII', 'bright'], ['Black Country, New Road', 'Good Will Hunting', 'chorus', 'V Iadd9', 'bright'],
  ['Billie Eilish', 'Happier Than Ever', 'verse', 'I IIId7 vi IV', 'sad'], ['Billie Eilish', 'Happier Than Ever', 'chorus', 'Iadd9 IIId7 vi ii V', 'sad'],
  ['Billie Eilish', "Halley's Comet", 'verse', 'I IIId7 vi IV', 'sad'], ['Billie Eilish', 'Getting Older', 'chorus', 'I iii/5 vi V IVmaj7', 'sad'],
  ['Billie Eilish', 'TV', 'verse', 'I vi IV V', 'sad'], ['Billie Eilish', 'TV', 'chorus', 'IV V I V/3 vi', 'sad'],
  ['Billie Eilish', 'The Greatest', 'chorus', 'IVmaj7 vi/5 V IVmaj7 ii7', 'sad'], ['Billie Eilish', 'SKINNY', 'instrumental', 'Imaj7 vi7', 'sad'],
  ['Billie Eilish', 'What Was I Made For?', 'intro', 'I iii IVmaj7', 'sad'], ['Billie Eilish', "when the party's over", 'verse', 'IV V vi V I', 'sad'],
  ['Billie Eilish', 'ocean eyes', 'chorus', 'IV V vi', 'sad'], ['Billie Eilish', 'i love you', 'pre-chorus', 'IV ii V iii V', 'sad'],
  ['Billie Eilish', 'BIRDS OF A FEATHER', 'verse', 'I vi ii V', 'bright'],
  ['Phoebe Bridgers', 'Garden Song', 'intro', 'Iadd11/5 vi6 ii9 IVmaj7', 'dreamy'], ['Phoebe Bridgers', 'Moon Song', 'chorus', 'I V/3 iii7 IV Vsus4', 'sad'],
  ['Phoebe Bridgers', 'Scott Street', 'chorus', 'ii IV I V IVadd11', 'sad'], ['Phoebe Bridgers', 'I Know the End', 'chorus', 'vi7 I IVadd9', 'bittersweet'],
  ['Phoebe Bridgers', 'Kyoto', 'chorus', 'ii IV I Vsus4', 'bittersweet'], ['Phoebe Bridgers', 'Savior Complex', 'verse', 'I/5 IV iv', 'bittersweet'],
  ['Phoebe Bridgers', 'Savior Complex', 'chorus', 'IV iv I/5 II', 'bittersweet'], ['Phoebe Bridgers', 'Funeral', 'chorus', 'vi IV I V', 'sad'],
  ['Sufjan Stevens', 'Fourth of July', 'verse', 'ii7 V I/5 V IV', 'sad'], ['Sufjan Stevens', 'Death with Dignity', 'intro', 'Imaj7 IV I/3 ii', 'bittersweet'],
  ['Sufjan Stevens', 'Casimir Pulaski Day', 'verse', 'V IV ii I', 'bittersweet'], ['Sufjan Stevens', 'Mystery of Love', 'verse', 'IV iii/3 vi iii', 'sad'],
  ['Sufjan Stevens', 'Mystery of Love', 'chorus', 'ii7 V vi V/3 I', 'sad'],
  ['Mitski', 'Nobody', 'verse', 'Vsus2 IV iii ii7 Iadd9', 'sad'], ['Mitski', 'Nobody', 'chorus', 'ii V13 Imaj7 IVmaj7', 'bittersweet'],
  ['Mitski', 'Your Best American Girl', 'pre-chorus', 'IV V vi iii IV', 'sad'], ['Mitski', 'Your Best American Girl', 'chorus', 'I IV V vi', 'bright'],
  ['Modern Baseball', 'The Thrash Particle', 'verse', 'IVmaj7 vi7 I', 'bittersweet'], ['Modern Baseball', 'The Thrash Particle', 'pre-chorus', 'ii11 IVmaj7 I', 'bittersweet'],
  ['Modern Baseball', 'Hiding', 'verse', 'I vi III IV iv I', 'bittersweet'], ['Modern Baseball', 'Hiding', 'turnaround', 'V IV I', 'bright'],
  ['Modern Baseball', 'Hiding', 'late verse', 'vi bVI V IV', 'sad'],
  ['Dead Calm', 'Chance', 'verse', 'I V/3 vi IV', 'sad'], ['Dead Calm', 'Chance', 'intro', 'I vi IV', 'sad'], ['Dead Calm', 'Slump', 'verse', 'I IV', 'bright'],
  ['Dead Calm', 'Sweat and Tears', 'verse', 'I vi', 'sad'], ['Dead Calm', 'Bleed', 'verse', 'I ii9 I/4', 'bittersweet'], ['Dead Calm', 'Wrong', 'main', 'I iii vi IV', 'sad'],
  ['American Football', 'Never Meant', 'intro', 'I IV V vi V', 'bittersweet'], ['Elliott Smith', 'Between the Bars', 'verse', 'vi IV I V vi', 'sad'],
  ['Elliott Smith', 'Independence Day', 'verse', 'IV iv', 'bittersweet'], ['Elliott Smith', 'Oh Well, Okay', 'chorus', 'iii vi IV I', 'sad'],
  ['Radiohead', 'Creep', 'verse', 'I III IV iv', 'sad'], ['Mom Jeans', 'Death Cup', 'chorus', 'I IV iv I', 'bittersweet']
];
const TOK = /^(b?)(III|II|IV|VII|VI|V|I|iii|ii|iv|vii|vi|v|i)(d7|maj7|add11|add9|sus2|sus4|13|11|9|7|6)?(?:\/(\d))?$/;
function parseTok(t, frame) {
  const m = t.match(TOK);
  if (!m) return null;
  const label = m[1] + m[2];
  if (!LABELS.includes(label)) return null;
  const col = m[3] || '', bassDeg = m[4] ? +m[4] : 1;
  const has = [];
  if (col === 'd7') has.push(10);
  else if (col === 'maj7') has.push(11);
  else if (col === '7' || col === '9' || col === '11' || col === '13') {
    /* the key's own seventh above this root */
    const r = LABEL_ROOT[label];
    const d = MAJOR.indexOf(r);
    has.push(d >= 0 ? pc(MAJOR[(d + 6) % 7] - r) : 10);
  }
  if (col === '9' || col === 'add9' || col === 'sus2') has.push(2);
  if (col === '11' || col === 'add11' || col === 'sus4') has.push(5);
  if (col === '6' || col === '13') has.push(9);
  const third = MINOR_LABELS[label] ? 3 : 4;
  const bassIv = bassDeg === 3 ? third : bassDeg === 5 ? 7 : bassDeg === 7 ? (col === 'maj7' ? 11 : 10) : bassDeg === 4 ? 5 : 0;
  return { label, has, sus: /sus/.test(col), bassIv, tok: t };
}
const TEMPLATES = [];
SONGS.forEach(([artist, song, section, prog, tag]) => {
  const toks = prog.split(' ').map(t => parseTok(t)).filter(Boolean);
  if (toks.length < 2) return;
  TEMPLATES.push({ artist, song, section, tag, toks, prog });
});

let TRANS = null;
function buildTrans() {
  const c = {}; LABELS.forEach(a => { c[a] = {}; LABELS.forEach(b => c[a][b] = 0); });
  CORPUS.forEach(([s, w]) => {
    const p = s.split(' ').filter(x => LABELS.includes(x) || x === 'vii');
    const seq = p.filter(x => x !== 'vii');
    for (let i = 0; i < seq.length - 1; i++) if (seq[i] !== seq[i + 1]) c[seq[i]][seq[i + 1]] += w;
    if (seq.length === 4 && seq[3] !== seq[0]) c[seq[3]][seq[0]] += w * 0.5;
  });
  TEMPLATES.forEach(t => {
    const seq = t.toks.map(x => x.label);
    for (let i = 0; i < seq.length - 1; i++) if (seq[i] !== seq[i + 1]) c[seq[i]][seq[i + 1]] += 1.2;
    if (seq.length >= 3 && seq[seq.length - 1] !== seq[0]) c[seq[seq.length - 1]][seq[0]] += 0.6;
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
/* Shapes known to work in a tuning: from songs and lessons read for this engine and from Ben's own verdicts.
   Keyed by the open-string notes. Shapes are string 6 to string 1. */
const TUNING_LIB = {
  /* DAEAC#E: Ben's five cleared loops and his first-ranked chord in each ranking group (2 Dec 2026) */
  '38-45-52-57-61-64': '442000 002000 x00000 220010 600000 400000 200000 x20000 x40000 002002 224000 x40200 740000 740200 x04000 x02000 x00410 240000 640000 004000 x00030 750000 077000 022000 x44200 452000 009000 002410 042000 224200 444000 400010 440000',
  /* open D: Lizzy McAlpine Doomsday, Tallest Man on Earth The Gardener (research 6 Dec) */
  '38-45-50-54-57-62': '000000 033300 055500 x40000 x20020 x20120 x20000 440000 5x0000 000000 000002 000020 000022 000030 000040 000042 000100 000300 002000 002200 002300 003300 005000 020020 022100 022200 033300 044300 044400 055400 055500 077700 088800 097000 099900 220000 220100 222100 222122 222200 222222 2x0000 333333 440000 442300 444000 444300 444344 4x0000 550000 554000 555400 555455 555500 555555 5x0000 770000 772000 777600 777700 777777 880880 999899 x00000 x00050 x00100 x02100 x02300 x02304 x02305 x10000 x10100 x20000 x20002 x20020 x20100 x20120 x20300 x22000 x30000 x40000 x40300 x42300 x44000 x50000 x50050 x55000 x77000 x99000',
  /* open D minor: theacousticguitarist.com open D minor lesson */
  '38-45-50-53-57-62': '000000 000100 010010 555555 777777 777877',
  /* standard: Dead Calm Chance, Slump, Sweat and Tears (the 3-3 anchor on the top strings) */
  '40-45-50-55-59-64': '320033 x32033 022033 320003 320002 022000 022002 022003 032013 200030 xx0233 x02210 x32010 022010'
};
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
  const lib = new Set((TUNING_LIB[T.join('-')] || '').split(' ').filter(Boolean));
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
    if (lib.has(ch.shape)) ch.f.lib = 1;
    const prev = bySig.get(ch.sig);
    const cost = c => c.fing * 2 + c.minF * 0.3 + (c.maxF - c.minF) - c.f.lib * 20;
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
    open: fr.filter(f => f === 0).length, sig: sorted.join('.'), f: chordFeatures(sorted, fr, id, fing, minF, maxF),
    ivs: pcs.map(p => pc(p - id.root)), dom7: id.third === 'maj' && pcs.some(p => pc(p - id.root) === 10)
  };
}
function shapeText(fr) { const big = fr.some(f => f != null && f > 9); return fr.map(f => f == null ? 'x' : String(f)).join(big ? '.' : ''); }
function parseShape(s) {
  s = String(s).trim().toLowerCase();
  const parts = /[\s,.\-]/.test(s) ? s.split(/[\s,.\-]+/).filter(Boolean) : [...s];
  if (parts.length !== 6) return null;
  return parts.map(p => p === 'x' ? null : parseInt(p, 10));
}

/* how often each chord type turns up in the song charts read for this engine (1 = constantly) */
const FAMILIAR = { '': 1, m: 1, '7': 0.9, maj7: 0.9, m7: 0.9, add9: 0.9, sus2: 0.85, sus4: 0.85, '6': 0.6, 'm(add9)': 0.7, '9': 0.6, maj9: 0.6, m9: 0.6,
  '5': 0.6, add11: 0.6, 'm(add11)': 0.55, '7sus4': 0.6, '6/9': 0.5, m6: 0.45, '13': 0.5, maj13: 0.4, 'm7(11)': 0.45, 'm7(add11)': 0.45, m11: 0.45, '9sus4': 0.4, maj7sus2: 0.35 };
/* interval roughness: 0 unison .. 1 half step, by interval class, larger when low */
const ROUGH = [0, 1, 0.55, 0.22, 0.18, 0.1, 0.45, 0.03, 0.2, 0.16, 0.35, 0.7];
function innerMutes(fr) { const on = fr.map(f => f != null); const a = on.indexOf(true), b = on.lastIndexOf(true); for (let i = a; i <= b; i++) if (!on[i]) return true; return false; }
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
    dbl: new Set(s).size < s.length ? 1 : 0,
    /* real songs use a clear chord plus one or two colour notes */
    clarity: id.third !== 'none' ? (id.ext <= 2 ? 1 : 0.3) : (id.ext <= 1 ? 0.6 : 0.1),
    fam: FAMILIAR[id.suf] != null ? FAMILIAR[id.suf] : 0.25,
    lib: 0,
    /* a muted string between sounding strings: hard to strum, sounds thin */
    inner: innerMutes(fr) ? 1 : 0,
    /* every string from the bass up to string 1 rings, five or six of them: a chord you can strum hard */
    strum: !innerMutes(fr) && s.length >= 5 ? 1 : 0
  };
}

/* ---------- weights (what the engine values; critiques move these) ---------- */
const C0 = { full: 0.35, low: 0.35, gap: 0.7, rough: -0.5, mud: -0.9, open: 0.45, rub: 0.35, ext: 0.25, fingers: -0.35, stretch: -0.3, height: -0.6, rootpos: 0.7, third: 0.25, dbl: -0.05, clarity: 0.6, fam: 0.7, lib: 0.7, inner: -1.4, strum: 0.6 };
const W0 = { func: 1.4, style: 1.5, expect: 0.5, surp: 0.8, novel: 0, vl: -0.7, roof: -1.6, melody: 1.1, bass: 0.8, bdist: 0.5, contrary: 0.35, susp: 0.6, common: 0.35, tension: 0.45, pull: 0.6, hand: -0.5, borrow: -0.35, minor: 0, chordQ: 1.0, minQ: 0.6, variety: 0.3, power: 0.25, pedal: 0, high: -0.2, tonic: 0.1, dIIIvi: 0.5, dMinIV: 0.5, dHover: 0.3, dIii: 0.2, dPlagal: 0.3, dVI: -0.1, dI7IV: 0.35, anchor: 0, clarity: 0.5, lib: 0.4 };
const STRATS = {
  melody: { name: 'Singing top line', how: 'The top note carries a tune, so pick or strum so the high string comes through.' },
  walk: { name: 'Walking bass', how: 'Thumb on the bass, fingers on the top strings. Let the bass walk.' },
  pedal: { name: 'Pedal and slide', how: 'Let the low string ring under every chord while the shape on top moves.' },
  strum: { name: 'Big strummed chords', how: 'Full strums, let each chord ring for the whole bar.' },
  schema: { name: 'Real-song pattern', how: 'Strum or pick. The chord order comes from a pattern used in real songs.' },
  colour: { name: 'One colour chord', how: 'Strum slowly and let the borrowed chord ring a little longer.' },
  high: { name: 'Up the neck, open strings ringing', how: 'Pick the strings one at a time so the open strings ring against the fretted notes.' },
  song: { name: 'From a real song', how: 'Play it the way the song does: slow, let each chord ring, and listen for the colour note.' },
  foundation: { name: 'Built from how progressions work', how: 'Strum or pick. The chord order follows functional harmony: which chords pull toward which, and how the loop lands.' },
  claude: { name: 'Written by Claude', how: 'Strum or pick. Ask Claude in the chat above why it chose these chords.' },
  anchor: { name: 'Anchored top strings', how: 'Keep the fingers on the top two strings still and let the bass and middle strings change under them.' }
};
function newState() { return { v: 1, W: {}, C: {}, strat: {}, shapes: {}, types: {}, trans: {}, fmean: {}, n: 0, log: [] }; }
const fin = x => (typeof x === 'number' && isFinite(x)) ? x : 0;
const wget = (st, k) => (W0[k] || 0) + fin(st && st.W && st.W[k]);
const cget = (st, k) => (C0[k] || 0) + fin(st && st.C && st.C[k]);
const typeKey = ch => ch.suf + '|' + (ch.rootPos ? 'r' : pc(ch.bass - ch.root));
function chordScore(ch, st, extra) {
  let s = 0;
  for (const k in C0) s += cget(st, k) * fin(ch.f[k]);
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
    func: clamp(harmony(labels, "any").v / 4, -1, 1.5),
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
    tonic: labels.some(l => l === 'I' || l === 'i') ? 1 : 0,
    dIIIvi: labels.some((l, i) => l === 'III' && labels[(i + 1) % n] === 'vi') ? 1 : 0,
    dMinIV: labels.some((l, i) => l === 'iv' && (labels[(i + n - 1) % n] === 'IV' || labels[(i + 1) % n] === 'I')) ? 1 : 0,
    dHover: chs.some((c, i) => !sameBass && c.bass === nx(i).bass && c.label !== nx(i).label) ? 1 : 0,
    dIii: labels.includes('iii') ? 1 : 0,
    dPlagal: labels.some((l, i) => (l === 'IV' || l === 'iv' || l === 'ii') && labels[(i + 1) % n] === 'I') ? 1 : 0,
    dVI: labels.some((l, i) => l === 'V' && labels[(i + 1) % n] === 'I') ? 1 : 0,
    dI7IV: chs.some((c, i) => c.label === 'I' && c.dom7 && nx(i).label === 'IV') ? 1 : 0,
    anchor: (() => { const t1 = chs.map(c => c.frets[5]), t2 = chs.map(c => c.frets[4]); const same = t1.filter((x, i) => x != null && x === t1[0] && t2[i] === t2[0]).length; return same >= n ? 1 : same >= n - 1 ? 0.5 : 0; })(),
    clarity: mean(chs.map(c => c.f.clarity)),
    lib: mean(chs.map(c => c.f.lib))
  };
}
function scoreLoop(chs, st, ov) {
  const f = features(chs, st);
  let s = 0;
  for (const k in W0) s += (wget(st, k) + ((ov && ov[k]) || 0)) * fin(f[k]);
  if (f.borrow > 1) s -= 5;
  return { s, f };
}


/* ---------- the foundation: functional harmony with in-key chords (research 11 Dec 2026) ----------
   Scale-degree roots: I=0 ii=1 iii=2 IV=3 V=4 vi=5. Functions: tonic (I, vi, iii), predominant (IV, ii), dominant (V).
   Root motion, strongest first: down a fifth (circle of fifths), down a third, up a step, up a fifth / plagal, down a step, up a third. */
const DEG = { I: 0, ii: 1, iii: 2, IV: 3, V: 4, vi: 5 };
const FUNC = { I: 'T', vi: 'T', iii: 'T', IV: 'P', ii: 'P', V: 'D' };
const MOTION = { 3: ['down a fifth', 1.0], 5: ['down a third', 0.7], 1: ['up a step', 0.6], 4: ['up a fifth', 0.45], 6: ['down a step', 0.35], 2: ['up a third', 0.15] };
const motionOf = (a, b) => (DEG[a] == null || DEG[b] == null) ? null : MOTION[((DEG[b] - DEG[a]) % 7 + 7) % 7] || null;
/* sad and bittersweet loops with no borrowed chords, from the research file (minor-key songs moved to the relative major) */
const FOUNDATION = [
  { p: 'vi IV I V', name: 'the four-chord loop started on the minor chord', who: 'Axis progression; the "sensitive" or "pessimistic" order', m: 'sad bittersweet any' },
  { p: 'vi V IV V', name: 'a falling minor loop', who: 'Gotye, Somebody That I Used to Know', m: 'sad dark' },
  { p: 'vi I V IV', name: 'a minor loop that touches the major home', who: 'Adele, Hello', m: 'sad bittersweet' },
  { p: 'vi IV V iii', name: 'a minor loop that ends on the minor three chord', who: 'Evanescence, My Immortal', m: 'sad dark' },
  { p: 'IV V vi vi', name: 'two major chords climbing into the minor', who: 'Billie Eilish, ocean eyes', m: 'sad dreamy' },
  { p: 'IV V iii vi', name: 'the royal road', who: 'J-pop staple: Yoasobi, Kiroro; Taylor Swift, Starlight', m: 'bittersweet sad' },
  { p: 'IV V vi iii', name: 'a climb into the minor chord, then down to the three chord', who: 'Charlie Puth and Selena Gomez, We Don\'t Talk Anymore', m: 'sad bittersweet' },
  { p: 'IV V I IV', name: 'a loop that keeps landing on the four chord', who: 'Sia, Chandelier', m: 'bittersweet bright' },
  { p: 'IV ii vi iii', name: 'an all-minor middle with no five chord', who: 'Paramore, Decode', m: 'dark sad' },
  { p: 'I iii IV IV', name: 'the home chord, the wistful three chord, then the four chord held for two bars', who: 'Billie Eilish, What Was I Made For?', m: 'bittersweet sad dreamy' },
  { p: 'I V IV I', name: 'a major loop that falls back home by the soft plagal step', who: 'Mayday Parade, Oh Well, Oh Well', m: 'bittersweet bright' },
  { p: 'I V vi IV', name: 'the four-chord loop', who: 'Axis progression', m: 'bittersweet bright any' },
  { p: 'I vi IV V', name: 'the doo-wop loop', who: '1950s ballads', m: 'bittersweet bright' },
  { p: 'I vi ii V', name: 'the circle-of-fifths turnaround', who: 'jazz and doo-wop standard', m: 'bittersweet dreamy' },
  { p: 'IV V vi I', name: 'the hopscotch loop', who: 'common in pop since 2010', m: 'bittersweet any' },
  { p: 'vi iii IV I', name: 'the middle of the Pachelbel canon', who: 'Pachelbel canon chain', m: 'sad bittersweet dreamy' },
  { p: 'I V vi iii', name: 'the start of the Pachelbel canon', who: 'Pachelbel canon chain', m: 'bittersweet dreamy' },
  { p: 'vi ii V I', name: 'a run of falling fifths from the minor chord home', who: 'circle-of-fifths chain', m: 'bittersweet bright' },
  { p: 'iii vi ii V', name: 'a run of falling fifths all the way round', who: 'circle-of-fifths chain', m: 'dreamy bittersweet' },
  { p: 'vi ii IV V', name: 'two minor chords, then a climb', who: 'minor-key pop', m: 'sad' },
  { p: 'ii IV vi V', name: 'a loop that never touches home', who: 'open-ended pop loop', m: 'dreamy sad' },
  { p: 'vi IV ii V', name: 'a minor chord, falling thirds, then the five chord left hanging', who: 'minor-key pop', m: 'sad dark' },
  { p: 'IV I V vi', name: 'the four-chord loop started on IV, ending deceptively on vi', who: 'Axis progression', m: 'sad bittersweet' },
  { p: 'vi V IV iii', name: 'a stepwise fall from the minor chord', who: 'descending lament line', m: 'sad dark' }
];
/* how well a chord order follows functional harmony, and how well it fits the mood. Returns {v, notes} */
function harmony(seq, mood) {
  const n = seq.length;
  let v = 0;
  const notes = [];
  if (!seq.every(l => DEG[l] != null)) v -= 0.6; /* a borrowed chord: allowed only when asked for */
  let circle = 0, retro = 0;
  for (let i = 0; i < n; i++) {
    const a = seq[i], b = seq[(i + 1) % n];
    const m = motionOf(a, b);
    if (m) { v += m[1] * (i === n - 1 ? 0.7 : 1); if (m[0] === 'down a fifth') circle++; }
    if (FUNC[a] === 'D' && FUNC[b] === 'P') retro++;
  }
  v -= 0.15 * retro; /* V to IV: rock uses it all the time (392 against 514 IV to V in the rock corpus), so only a small cost */
  /* the phrase model: tonic, then predominant, then dominant, then back to tonic */
  const fs = seq.map(l => FUNC[l] || 'x').join('');
  if (/T+P+D/.test(fs + fs)) v += 0.4;
  const last = seq[n - 1], first = seq[0];
  const minors = seq.filter(l => l === 'vi' || l === 'ii' || l === 'iii').length;
  const M = mood || 'any';
  const end = last + '>' + first;
  if (M === 'sad' || M === 'dark') {
    if (first === 'vi') v += 1.0; else if (seq.includes('vi')) v += 0.3; else v -= 0.8;
    v += 0.35 * Math.min(minors, 3);
    if (end === 'V>I') v -= 0.8; /* the strong home cadence closes the wound; sad loops avoid it */
    if (end === 'V>vi') v += 0.5; /* deceptive: the ear expects home and gets the minor chord */
    if (/V>vi|IV>vi|iii>vi|ii>vi/.test(end)) v += 0.2;
    for (let i = 0; i < n - 1; i++) if (DEG[seq[i + 1]] === DEG[seq[i]] - 1) v += 0.15; /* stepwise fall, the lament shape */
  } else if (M === 'bittersweet') {
    if (seq.includes('vi') || seq.includes('iii')) v += 0.5;
    if (seq.includes('I') || seq.includes('IV')) v += 0.3;
    if (seq.join(' ').includes('V iii') || seq.join(' ').includes('V vi')) v += 0.4;
    if (end === 'V>I') v -= 0.3;
  } else if (M === 'dreamy') {
    if (/IV>I|I>IV|ii>IV|IV>ii/.test(seq.map((l, i) => l + '>' + seq[(i + 1) % n]).join(' '))) v += 0.4;
    if (end === 'V>I') v -= 0.4;
    if (seq.includes('iii') || seq.includes('ii')) v += 0.3;
  } else if (M === 'bright') {
    if (first === 'I') v += 0.6;
    if (end === 'V>I' || end === 'IV>I') v += 0.5;
    v -= 0.2 * Math.max(0, minors - 1);
  }
  if (circle >= 2) notes.push(`${circle} of the moves fall by a fifth, round the circle of fifths, the strongest pull there is between chords`);
  else if (circle === 1) notes.push('one move falls by a fifth (circle of fifths), the strongest pull between chords');
  const cad = { 'V>I': 'The loop closes with V to I, the full home cadence', 'IV>I': 'The loop closes with IV to I, the soft "amen" cadence', 'V>vi': 'The loop closes with V to vi, a deceptive cadence: the ear expects home and gets the minor chord', 'IV>vi': 'The loop goes from IV back to vi, so the minor chord keeps feeling like home' };
  if (cad[end]) notes.push(cad[end]);
  else if (last === 'V') notes.push('The loop ends on V, a half cadence, so it hangs open');
  else if (last === 'IV') notes.push('The loop ends on IV and never resolves, so it keeps floating');
  if ((M === 'sad' || M === 'dark') && first === 'vi') notes.push('It starts on vi, so the minor chord sounds like home while every chord stays in the key');
  return { v, notes };
}
function foundationPlans(mood, avail, len) {
  return FOUNDATION.filter(x => x.m.split(' ').includes(mood) || mood === 'any').map(x => x.p.split(' ')).filter(p => p.length === len && p.every(l => avail.has(l)));
}
const foundationOf = seq => FOUNDATION.find(x => x.p === seq.join(' '));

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
  if (foundationOf(seq) && n - new Set(seq).size === 1) v += 0.5; /* a held chord in a known loop (I iii IV IV) is on purpose */
  v += wget(st, 'func') * harmony(seq, mood).v + wget(st, 'style') * styleScore(seq, st); /* the foundation outweighs the older corpus counts */
  return v;
}

/* ---------- voicing search ---------- */
function stratFilter(strat, T) {
  if (strat === 'strum') return c => c.nStr >= 5 && c.bass <= T[0] + 9;
  if (strat === 'high') return c => c.minF >= 4 && c.open >= 2;
  if (strat === 'walk') return c => c.nStr >= 4;
  if (strat === 'anchor' || strat === 'song') return c => c.f.clarity >= 0.6;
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
    high: { melody: 0.4 },
    song: { expect: 0.3 },
    anchor: { roof: 1.6, anchor: 1.8, bass: 0.6, bdist: 0.5, melody: -0.6 }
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
    const sp = o.spec && o.spec[i];
    if (sp && sp.bassIv) { const f = pool.filter(c => pc(c.bass - c.root) === sp.bassIv); if (f.length >= 2) pool = f; }
    else if (sp) { const f = pool.filter(c => c.rootPos); if (f.length >= 4) pool = f; }
    const cx = (o.chordBias && o.chordBias[i]) || o.chordAll || null;
    const specBonus = c => !sp ? 0 : sp.has.reduce((a, h) => a + (c.ivs.includes(h) ? 0.7 : -0.3), 0) + (sp.sus ? (c.third === 'none' ? 0.5 : -0.3) : (c.third === 'none' ? -0.4 : 0));
    return pool.map(c => ({ c, s: chordScore(c, st, cx) + specBonus(c) - (o.pen ? o.pen(c) : 0) })).sort((a, b) => b.s - a.s).slice(0, K);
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
const EXTRA_LIB = {};
/* shapes from Ben's own chord library count as known-good for that tuning */
function setUserChords(notes, shapes) { EXTRA_LIB[notes.join('-')] = new Set(shapes); }
function context(tuning, key, st) {
  const all = enumerate(tuning, key);
  const ex = EXTRA_LIB[tuning.notes.join('-')];
  if (ex) all.forEach(c => { if (ex.has(c.shape)) c.f.lib = 1; });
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
  const frame = frameTonic(ctx.key);
  const d = id ? describe(fr, mids, id, frame, fingersNeeded(fr)) : null;
  if (d) return d;
  return looseChord(fr, mids, id, frame, ctx.key);
}
/* a shape the engine would not have picked (outside the key, or no chord name): keep it exactly as played */
function looseChord(fr, mids, id, frame, key) {
  const ms = mids.filter(m => m != null);
  if (!ms.length) return null;
  const sorted = ms.slice().sort((a, b) => a - b);
  const bass = sorted[0], top = sorted[sorted.length - 1];
  const pcs = [...new Set(ms.map(pc))];
  const root = id ? id.root : pc(bass);
  const third = id ? id.third : pcs.includes(pc(root + 4)) ? 'maj' : pcs.includes(pc(root + 3)) ? 'min' : 'none';
  const r = pc(root - frame);
  const label = DIATONIC[r] && (third === 'none' || (MINOR_LABELS[DIATONIC[r]] ? third === 'min' : third === 'maj')) ? DIATONIC[r]
    : (BORROWED.find(b => b[0] === r && b[1] === third) || [])[2] || DIATONIC[r] || 'I';
  const fretted = fr.filter(f => f != null && f > 0);
  const minF = fretted.length ? Math.min(...fretted) : 0, maxF = fretted.length ? Math.max(...fretted) : 0;
  const fing = fingersNeeded(fr);
  const idx = id || { root, suf: '', third, ext: 0, rootPos: pc(bass) === root };
  const name = id ? NAMES[id.root] + id.suf + (id.rootPos ? '' : '/' + NAMES[pc(bass)]) : [...new Set(sorted.map(m => pname(m, key)))].join(' ');
  return {
    frets: fr, shape: shapeText(fr), mids, sorted, bass, top, pcs, root, suf: idx.suf, third, ext: idx.ext, rootPos: idx.rootPos, name, label,
    borrowed: isBorrowed(label), outs: pcs.map(p => pc(p - frame)).filter(x => !MAJOR.includes(x)), nStr: ms.length, fing: Math.min(fing, 4), minF, maxF,
    open: fr.filter(f => f === 0).length, sig: sorted.join('.'), f: chordFeatures(sorted, fr, idx, Math.min(fing, 4), minF, maxF),
    ivs: pcs.map(p => pc(p - root)), dom7: third === 'maj' && pcs.some(p => pc(p - root) === 10), loose: true
  };
}

/* ---------- exact edits: "chord 2, string 3, fret 4", "mute string 6 on the last chord", "chord 1 = x20020" ---------- */
const ORD = { first: 1, '1st': 1, one: 1, second: 2, '2nd': 2, two: 2, third: 3, '3rd': 3, three: 3, fourth: 4, '4th': 4, four: 4, fifth: 5, '5th': 5, five: 5, sixth: 6, '6th': 6, six: 6 };
const numOf = w => w == null ? null : /^\d+$/.test(w) ? +w : ORD[w] != null ? ORD[w] : null;
function stringOf(txt, T) {
  const t = txt.toLowerCase();
  let m = t.match(/\b(?:string|str)\s*(?:number\s*)?(\d|one|two|three|four|five|six)\b/) || t.match(/\b(\d|1st|2nd|3rd|4th|5th|6th|first|second|third|fourth|fifth|sixth)\s*string\b/);
  if (m) { const v = numOf(m[1]); if (v >= 1 && v <= 6) return v; }
  if (/\b(high|top|thinnest|highest)(est)? (e )?string\b|\bhigh e\b/.test(t)) return 1;
  if (/\b(low|bottom|thickest|lowest)(est)? (e |d )?string\b|\blow e\b|\blow d\b/.test(t)) return 6;
  const nm = t.match(/\b([a-g])(#| sharp)? string\b/);
  if (nm && T) {
    let p = NAMES.indexOf(nm[1].toUpperCase()); if (nm[2]) p++;
    const hits = T.map((n, i) => pc(n) === pc(p) ? 6 - i : 0).filter(Boolean);
    if (hits.length === 1) return hits[0];
  }
  return null;
}
function parseEdits(text, n, names, T) {
  const raw = String(text || '');
  const parts = raw.split(/[.;!?\n]+|,|\band\b|\bthen\b|\balso\b/i).map(x => x.trim()).filter(Boolean);
  const edits = [], used = [];
  let lastChord = null, chordPart = null, pend = null;
  const push = (e, part) => {
    edits.push(e); used.push(part);
    if (pend && pend.text !== part) used.push(pend.text);
    if (chordPart && chordPart !== part) used.push(chordPart);
    pend = null; chordPart = null;
  };
  for (const part of parts) {
    const t = part.toLowerCase().replace(/[\u2019']/g, "'");
    const bare = part.replace(/\b(?:\d{1,2}|first|second|third|fourth|fifth|sixth|seventh|one|two|three|four|five|six)(?:st|nd|rd|th)?\s*(?:fret|string)s?\b|\b(?:fret|string)s?\s*(?:number\s*)?(?:\d{1,2}|one|two|three|four|five|six)\b|\b[a-g]#? string\b/gi, ' ');
    const tg = findTargets(bare, n, names || []);
    if (tg.length === 1) { lastChord = tg[0]; chordPart = part; }
    /* a whole shape: "chord 3 x20020" or "make the last one 0.12.11.0.0.0" */
    const sh = t.match(/(?:^|\s|:|=)((?:[x0-9]){6}|(?:[x0-9]{1,2}[.\-]){5}[x0-9]{1,2})(?=\s|$)/);
    if (sh && /[x0-9]/.test(sh[1]) && !/^\d{1,2}$/.test(sh[1])) {
      const fr = parseShape(sh[1]);
      if (fr && fr.some(f => f != null)) { push({ i: lastChord, shape: fr, text: part }, part); continue; }
    }
    let s = stringOf(t, T);
    let fret, rel = null, act = true, m;
    if (/\b(mute|muted|mutes|off|don'?t play|skip|x)\b/.test(t) && !/\bunmute\b/.test(t)) fret = null;
    else if (/\bopen\b/.test(t) && !/\bfret\s*\d/.test(t)) fret = 0;
    else if ((m = t.match(/\bfret\s*(?:number\s*)?(\d{1,2}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/) || t.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s*fret\b/) || t.match(/\b(first|second|third|fourth|fifth|sixth|seventh)\s*fret\b/))) {
      const w = m[1]; const words = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7 };
      fret = /^\d+$/.test(w) ? +w : words[w];
    } else if ((m = t.match(/\b(up|higher|down|lower)\s*(?:by\s*)?(a|one|1|two|2|three|3)?\s*(?:fret|frets|half step|semitone)\b/) || (s && t.match(/\b(up|higher|down|lower)\b()/)))) {
      const k = { a: 1, one: 1, '1': 1, two: 2, '2': 2, three: 3, '3': 3 }[m[2] || 'a'];
      rel = /up|higher/.test(m[1]) ? k : -k;
    } else act = false;
    /* "string 3, fret 4": the string and the fret can sit in neighbouring pieces */
    if (s && !act) { pend = { s, text: part }; continue; }
    if (!s && act && pend) s = pend.s;
    if (!s || !act) continue;
    push(rel != null ? { i: lastChord, s, rel, text: part } : { i: lastChord, s, fret, text: part }, part);
  }
  return { edits, used };
}
function applyEdits(shapes, edits, n) {
  const out = shapes.map(x => parseShape(x).slice());
  const done = [], missing = [];
  edits.forEach(e => {
    if (e.i == null || e.i < 0 || e.i >= n) { missing.push(e); return; }
    if (e.shape) { out[e.i] = e.shape.slice(); done.push(e); return; }
    const idx = 6 - e.s;
    if (e.rel != null) { const cur = out[e.i][idx]; if (cur == null) { missing.push(e); return; } out[e.i][idx] = Math.max(0, cur + e.rel); }
    else out[e.i][idx] = e.fret;
    done.push(e);
  });
  return { frets: out, done, missing };
}

/* ---------- batch ---------- */
const STRAT_PRIOR = { foundation: 2.2, song: 0.9, anchor: 0.3, melody: 0.3, colour: 0.1 };
function stratOrder(st, r) {
  const ks = Object.keys(STRATS);
  const o = ks.map(k => ({ k, v: (STRAT_PRIOR[k] || 0) + ((st.strat && st.strat[k]) || 0) + r() * 1.2 })).sort((a, b) => b.v - a.v).map(x => x.k);
  /* real-song loops get two slots in a batch unless the user has turned against them */
  if (!(st.strat && st.strat.foundation < -0.5)) o.splice(2, 0, 'foundation');
  return o;
}
function generate(ctx, o) {
  o = o || {};
  const st = ctx.st, mood = o.mood || 'any', count = o.count || 6, len = o.len || 4;
  /* in-key chords only unless borrowed chords are switched on */
  const availAll = ctx.avail;
  ctx.mood = mood; ctx.allowBorrow = !!o.allowBorrow;
  if (!o.allowBorrow) ctx.avail = new Set([...availAll].filter(l => DEG[l] != null));
  try { return generateIn(ctx, o, st, mood, count, len); } finally { ctx.avail = availAll; }
}
function generateIn(ctx, o, st, mood, count, len) {
  /* what the last batches showed: shapes and chord orders seen recently cost points, so batches stop repeating */
  st.recent = st.recent || { shapes: {}, plans: {} };
  const RS = st.recent.shapes, RP = st.recent.plans;
  const res = generateCore(ctx, o, st, mood, count, len, RS, RP);
  for (const k in RS) { RS[k] *= 0.6; if (RS[k] < 0.1) delete RS[k]; }
  for (const k in RP) { RP[k] *= 0.6; if (RP[k] < 0.1) delete RP[k]; }
  res.forEach(x => { x.shapes.forEach(sh => { const c = ctx.all.find(q => q.shape === sh); const k = c ? c.sig : sh; RS[k] = (RS[k] || 0) + 1; }); RP[x.plan.join(' ')] = (RP[x.plan.join(' ')] || 0) + 1; });
  return res;
}
function generateCore(ctx, o, st, mood, count, len, RS, RP) {
  const r = rnd(o.seed || (Date.now() & 0xffffffff));
  const M = MOODS[mood] || MOODS.any;
  const order = stratOrder(st, r).filter(k => o.allowBorrow || k !== 'colour');
  const results = [];
  const usedPlans = new Set(o.avoidPlans || []);
  const usedShapes = new Map();
  (o.avoidShapes || []).forEach(s => usedShapes.set(s, 1));
  let si = 0;
  for (let guard = 0; results.length < count && guard < count * 3; guard++) {
    const strat = order[si++ % order.length];
    let plans;
    let srcOf = null;
    if (strat === 'foundation') plans = foundationPlans(mood, ctx.avail, len).concat(samplePlans(r, mood, ctx.avail, st, 40, false, len));
    else if (strat === 'schema') plans = SCHEMAS.map(s => s.split(' ')).filter(p => p.length === len && p.every(l => ctx.avail.has(l)));
    else if (strat === 'song') { const w = songWindows(ctx, mood, len, r, usedPlans); plans = w.map(x => x.plan); srcOf = new Map(w.map(x => [x.plan.join(' '), x])); }
    else plans = samplePlans(r, mood, ctx.avail, st, 50, strat === 'colour', len);
    plans = plans.filter(p => !usedPlans.has(p.join(' ')));
    if (!plans.length) continue;
    plans = plans.map(p => ({ p, v: planScore(p, st, mood) + r() * (strat === 'song' ? 2.5 : 1.2) - 3 * (RP[p.join(' ')] || 0) })).sort((a, b) => b.v - a.v).slice(0, strat === 'schema' || strat === 'song' ? 6 : 8);
    const ov = Object.assign({}, M.W, stratW(strat));
    let best = null;
    for (const { p } of plans) {
      let opts = { strat, ov, pen: c => (usedShapes.has(c.sig) ? 1.6 : 0) + 0.9 * Math.min(2, RS[c.sig] || 0) + (st.style && st.style.sigs[c.sig] ? 0.6 : 0), chordAll: strat === 'pedal' ? Object.assign({}, M.C, { rootpos: -0.7 }) : strat === 'walk' ? Object.assign({}, M.C, { rootpos: -0.4 }) : M.C };
      const src = srcOf && srcOf.get(p.join(' '));
      if (src) opts.spec = src.spec;
      if (strat === 'pedal') {
        const pb = ctx.T[0];
        if (![0, 7].includes(pc(pb - frameTonic(ctx.key))) && !(ctx.key.minor && pc(pb - ctx.key.tonic) === 0)) continue;
        opts.pedalBass = pb; opts.ov = Object.assign({}, ov, { bass: -wget(st, 'bass'), bdist: -wget(st, 'bdist'), pedal: 1.5 });
      }
      const v = voice(p, ctx, opts);
      for (const cand of v.slice(0, 12)) {
        const shared = cand.chs.filter(c => usedShapes.has(c.sig)).length;
        const seen = cand.chs.reduce((a, c) => a + Math.min(2, RS[c.sig] || 0), 0);
        const s = cand.s - shared * 2.5 - seen * 1.3 + ((st.strat && st.strat[strat]) || 0) * 0.1;
        if (!best || s > best.s) best = Object.assign({}, cand, { s, plan: p, strat, src: src ? src.src : null });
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
  return { strat: x.strat, mood, src: x.src || null, plan: x.plan || x.chs.map(c => c.label), shapes: x.chs.map(c => c.shape), names: x.chs.map(c => c.name), score: +x.s.toFixed(3), f: roundF(x.f), why: explain(x.chs, ctx, x.strat, x.f, x.src) };
}
/* four-chord windows from the real-song sections (a loop wraps, so a five-chord section gives five windows) */
function songWindows(ctx, mood, len, r, used) {
  const out = [];
  TEMPLATES.forEach(t => {
    const toks = t.toks;
    if (new Set(toks.map(x => x.label)).size < Math.min(3, len)) return;
    if (!toks.every(x => ctx.avail.has(x.label))) return;
    const tagW = mood === 'any' ? 1 : t.tag === mood ? 2.2 : (mood === 'sad' && t.tag === 'bittersweet') || (mood === 'bittersweet' && t.tag === 'sad') || (mood === 'dark' && t.tag === 'sad') ? 1.2 : 0.4;
    const starts = toks.length >= len ? toks.length : 1;
    for (let k = 0; k < starts; k++) {
      let win;
      if (toks.length >= len) win = Array.from({ length: len }, (_, j) => toks[(k + j) % toks.length]);
      else if (toks.length === len - 1) win = toks.concat([toks[0]]); /* three-chord section: the first chord comes back */
      else return;
      const plan = win.map(x => x.label);
      if (plan.some((l, j) => l === plan[(j + 1) % len])) continue;
      if (plan.filter(isBorrowed).length > 1) continue;
      if (used.has(plan.join(' '))) continue;
      out.push({ plan, spec: win, src: { artist: t.artist, song: t.song, section: t.section, prog: t.prog }, w: tagW * (0.5 + r()) + (k === 0 ? 0.6 : 0) });
    }
  });
  out.sort((a, b) => b.w - a.w);
  const seen = new Set(), res = [];
  for (const x of out) { const k = x.plan.join(' '); if (seen.has(k)) continue; seen.add(k); res.push(x); if (res.length >= 10) break; }
  return res;
}
const roundF = f => { const o = {}; for (const k in f) o[k] = +(+f[k]).toFixed(3); return o; };

/* ---------- explanations (plain language) ---------- */
function listNotes(ms, key) { return ms.map(m => noteName(m, useFlats(key))).join(', '); }
function explain(chs, ctx, strat, f, src) {
  const key = ctx.key, n = chs.length;
  f = f || features(chs, ctx.st);
  const out = [];
  out.push(`${STRATS[strat] ? STRATS[strat].name + '. ' : ''}In ${keyLabel(key)}: ${chs.map(c => displayLabel(c.label, key)).join(' ')}.`);
  const fnd = foundationOf(chs.map(c => c.label));
  if (fnd && !src) out.push(`This is ${fnd.name} (${fnd.who}).`);
  const hn = harmony(chs.map(c => c.label), ctx.mood || 'any').notes;
  if (hn.length) out.push(hn.slice(0, 2).map(x => x[0].toUpperCase() + x.slice(1)).join('. ') + '.');
  if (src) out.push(`Built on ${src.artist}, ${src.song} (${src.section}: ${src.prog}), moved to this key and voiced for this tuning.`);
  const L = chs.map(c => c.label);
  const at = pred => { for (let i = 0; i < n; i++) if (pred(i)) return i + 1; return 0; };
  const dev = [];
  if (f.dIIIvi) dev.push(`Chord ${at(i => L[i] === 'III')} is a major chord where a minor one belongs, leaning into the sad vi. Billie Eilish (Happier Than Ever), Big Thief (Paul) and Modern Baseball (Hiding) use this move.`);
  if (f.dMinIV) dev.push(`Chord ${at(i => L[i] === 'iv')} is the four chord turned minor, the bittersweet drop in Phoebe Bridgers' Savior Complex and Black Country, New Road's The Place Where He Inserted the Blade.`);
  if (f.dI7IV) dev.push('The home chord gets a flat seventh and tips into IV, as in The Place Where He Inserted the Blade.');
  if (f.dHover) dev.push('The bass holds still while the chord above it changes, like Adrianne Lenker\'s chords over a held bass.');
  if (f.anchor >= 1) dev.push('The top two strings stay put while the bass walks, the Dead Calm way (Chance, Slump).');
  if (f.dIii && !src) dev.push('It uses iii, the wistful chord Billie Eilish (What Was I Made For?) and Adrianne Lenker (Zombie Girl) lean on.');
  if (f.dPlagal && !f.dVI && dev.length < 2) dev.push('It reaches home from IV or ii, never from V, so the landing is soft.');
  dev.slice(0, 2).forEach(x => out.push(x));
  chs.forEach((c, i) => { if (c.borrowed && !(f.dMinIV && c.label === 'iv') && !(f.dIIIvi && c.label === 'III')) out.push(`Chord ${i + 1} (${c.name}) borrows ${c.outs.map(o => pname(o + frameTonic(key), key)).join(' and ')} from outside the key.`); });
  const tops = chs.map(c => c.top), basses = chs.map(c => c.bass);
  const tm = tops.map((t, i) => tops[(i + 1) % n] - t);
  if (f.roof >= 1) out.push(`Top note: ${noteName(tops[0], useFlats(key))} all the way through.`);
  else {
    const inner = tm.slice(0, n - 1);
    const steps = inner.filter(d => d && Math.abs(d) <= 2).length;
    const flips = inner.slice(1).filter((d, i) => d && inner[i] && Math.sign(d) !== Math.sign(inner[i])).length;
    const zig = flips >= n - 2;
    out.push(`Top note: ${listNotes(tops, key)}${steps >= 2 && !zig ? ', a little tune by step' : ''}.`);
  }
  if (f.pedal) out.push(`${noteName(basses[0], useFlats(key))} rings in the bass under every chord.`);
  else {
    const bsteps = basses.map((b, i) => Math.abs(basses[(i + 1) % n] - b)).slice(0, n - 1).filter(d => d && d <= 2).length;
    out.push(`Bass: ${listNotes(basses, key)}${bsteps >= 2 ? ', walking by step' : ''}.`);
  }
  if (!src && !dev.length) {
    const s = L.map((l, i) => surprisal(l, L[(i + 1) % n], ctx.st));
    let mx = 0; s.forEach((v, i) => { if (v > s[mx]) mx = i; });
    if (s[mx] > 3.3) {
      const a0 = L[mx], b0 = L[(mx + 1) % n];
      const u0 = LABELS.filter(x => x !== a0 && ctx.avail.has(x)).sort((x, y) => tp(a0, y) - tp(a0, x))[0];
      const to = (mx + 1) % n;
      out.push(`The surprise: after ${displayLabel(a0, key)} songs usually go to ${displayLabel(u0, key)}, this goes to ${displayLabel(b0, key)}${to ? ' (chord ' + (to + 1) + ')' : ''}.`);
    }
  }
  if (f.susp) out.push('One note hangs over a chord change, clashes, then steps down to settle.');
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
  let lm; const rl = /\bchords?\s*((?:\d|one|two|three|four)(?:\s*(?:,|and|&|\+|or)?\s*(?:\d|one|two|three|four)\b)*)/g;
  while ((lm = rl.exec(t))) lm[1].split(/[^a-z0-9]+/).forEach(w => { const v = /^\d$/.test(w) ? +w - 1 : NUMW[w]; if (v != null && v >= 0 && v < n) out.add(v); });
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
      if (Object.keys(asp).length || sent < 0 || wantsChange || (sent === 0 && !/\bkeep\b/.test(joined))) tg.forEach(i => { res.change.add(i); res.chordAspects[i] = Object.assign({}, res.chordAspects[i] || {}); for (const a in asp) res.chordAspects[i][a] = (res.chordAspects[i][a] || 0) + asp[a]; });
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
const UNDO_RX = /\b(undo|go back|back to (what it was|how it was|the (old|previous|last|earlier) (one|version))|revert|previous version|put it back|change it back|as it was|the way it was|bring back the (old|previous|last))\b/i;
const WHOLE_RX = /\b(all (the |four |4 )?chords|every chord|everything|whole (thing|loop|progression)|entire|completely|start over|from scratch|new progression|totally different)\b/i;
function revise(ctx, loop, text, o) {
  o = o || {};
  const n = loop.shapes.length;
  if (loop.mood) ctx.mood = loop.mood;
  if (!o.inner && UNDO_RX.test(String(text || ''))) return { parsed: parseCritique('', n, []), heard: 'go back to the version before', loop: null, undo: true };
  const names0 = loop.names || loop.shapes.map(s => { const c = chordFromShape(ctx, s); return c ? c.name : ''; });
  const pe = parseEdits(text, n, names0, ctx.T);
  if (!pe.edits.length && /\b(string|fret|mute|frets)\b/i.test(text) && !/\b(more|less|fewer|too)\b[^.]*\bstrings\b/i.test(text)) {
    return { parsed: parseCritique('', n, names0), heard: 'an exact change, but not all of it. Name the chord, the string (1 = high, 6 = low) and the fret, for example "chord 2, string 3, fret 4" or "chord 4, mute string 6"', loop: null, unclear: true };
  }
  if (pe.edits.length) {
    const ap = applyEdits(loop.shapes, pe.edits, n);
    if (!ap.done.length) return { parsed: parseCritique('', n, names0), heard: 'an exact change, but not which chord. Say the chord number too, for example "chord 2, string 3, fret 4"', loop: null, edits: ap };
    const chs0 = loop.shapes.map(s => chordFromShape(ctx, s));
    const chs1 = ap.frets.map(fr => chordFromShape(ctx, fr));
    if (chs1.some(c => !c)) return { parsed: parseCritique('', n, names0), heard: 'an exact change that leaves a chord with no strings, so nothing changed', loop: null, edits: ap };
    const same = ap.done.filter(e => chs1[e.i].shape === loop.shapes[e.i]);
    if (same.length === ap.done.length && !String(text).replace(new RegExp(pe.used.map(u => u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') || '$^', 'g'), '').trim().match(/[a-z]{3,}/i)) {
      return { parsed: parseCritique('', n, names0), heard: same.map(e => `chord ${e.i + 1} is already ${loop.shapes[e.i]}`).join('; ') + ', so nothing changed', loop: null, edits: ap };
    }
    const heardE = ap.done.map(e => e.shape ? `chord ${e.i + 1} becomes ${shapeText(e.shape)}` : `chord ${e.i + 1}, string ${e.s}: ${e.rel != null ? (e.rel > 0 ? 'up ' : 'down ') + Math.abs(e.rel) + ' fret' + (Math.abs(e.rel) > 1 ? 's' : '') : e.fret == null ? 'muted' : e.fret === 0 ? 'open' : 'fret ' + e.fret}`).join('; ');
    let rest = String(text);
    pe.used.forEach(u => { rest = rest.replace(u, ' '); });
    const p2 = parseCritique(rest, n, chs1.map(c => c && c.name));
    const edited = new Set(ap.done.map(e => e.i));
    const base = { shapes: chs1.map(c => c.shape), names: chs1.map(c => c.name), plan: chs1.map(c => c.label), strat: loop.strat, mood: loop.mood, src: loop.src };
    const fE = features(chs1, ctx.st);
    let packed = { strat: loop.strat, mood: loop.mood, src: loop.src || null, plan: base.plan, shapes: base.shapes, names: base.names, score: 0, f: roundF(fE), why: explain(chs1, ctx, loop.strat, fE, loop.src) };
    let heard = heardText(p2, n);
    const more = p2.change.filter(i => !edited.has(i));
    if (more.length || (Object.keys(p2.aspects).length && !p2.change.length)) {
      const r2 = revise(ctx, base, rest, { lockIdx: [...edited] });
      if (r2.loop) packed = r2.loop;
    } else heard = '';
    const chsF = packed.shapes.map(s => chordFromShape(ctx, s));
    packed.changed = describeChanges(chs0, chsF, ctx);
    return { parsed: p2, heard: heardE + (heard ? '; ' + heard : ''), loop: packed, edits: ap };
  }
  const st = ctx.st;
  const chs = loop.shapes.map(s => chordFromShape(ctx, s));
  const p = parseCritique(text, n, loop.names || chs.map(c => c && c.name));
  if (o.lockIdx) { o.lockIdx.forEach(i => { p.keep.push(i); p.change = p.change.filter(x => x !== i); }); }
  let change = p.change.slice();
  const keep = new Set(p.keep);
  const global = Object.keys(p.aspects).length > 0;
  if (!change.length && !global && p.sentiment > 0 && !o.force) return { parsed: p, heard: heardText(p, n), loop: null, praise: true };
  if (o.forceChange) change = o.forceChange.slice();
  else if (!change.length) {
    const free = [...Array(n).keys()].filter(i => !keep.has(i) && !(o.lockIdx || []).includes(i));
    if ((global || p.sentiment <= 0) && free.length > 2 && !WHOLE_RX.test(String(text || ''))) {
      /* no chord named: try changing one chord, then two, and keep the rest exactly as they were */
      const subs = [];
      free.forEach((a, i) => { subs.push([a]); free.slice(i + 1).forEach(b => subs.push([a, b])); });
      let bestR = null, bestV = -Infinity;
      for (const sub of subs) {
        const r = revise(ctx, loop, text, Object.assign({}, o, { inner: true, forceChange: sub }));
        if (!r.loop) continue;
        const v = r.loop.score - 0.35 * sub.length;
        if (v > bestV) { bestV = v; bestR = r; }
      }
      if (bestR) return bestR;
    }
    if (global || p.sentiment <= 0) change = free;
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
        if (!ctx.allowBorrow && DEG[l] == null) continue;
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
      change.forEach(i => {
        s += chordScore(cand.chs[i], st, chordBias[i]) * 0.8;
        /* small changes first: every string that moves costs a little, a new root costs more */
        const a = chs[i], b = cand.chs[i];
        if (a && b) { const d = a.frets.filter((f, k) => f !== b.frets[k]).length; s -= (p.change.includes(i) ? 0.06 : 0.22) * d + (a.label !== b.label && !swappable.includes(i) ? (p.change.includes(i) ? 0.3 : 0.6) : 0); if (p.change.includes(i) && !Object.keys(p.chordAspects[i] || {}).length && !global && d <= 1 && a.label === b.label) s -= 0.6; }
      });
      if (pi === 0 && (swappable.length || (p.sentiment < 0 && change.length))) s -= 1.2; /* a mood, surprise or ending wish wants new roots */
      if (cand.chs.every((c, i) => c.sig === (chs[i] && chs[i].sig))) s -= 99;
      if (!best || s > best.s) best = Object.assign({}, cand, { s, plan });
    }
  });
  if (!best) return { parsed: p, heard: heardText(p, n), loop: null };
  const changes = describeChanges(chs, best.chs, ctx);
  const keepsSrc = loop.src && best.plan.join(' ') === (loop.plan || []).join(' ');
  const packed = pack(Object.assign({}, best, { strat: loop.strat, src: keepsSrc ? loop.src : null }), ctx, loop.mood);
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
function bump(obj, k, d, lim) { if (!isFinite(d)) return; obj[k] = clamp(fin(obj[k]) + d, -(lim || 2.5), lim || 2.5); }
function learnFeatures(st, f, sign, lr) {
  for (const k in W0) {
    if (!isFinite(f[k])) continue;
    const m = isFinite(st.fmean[k]) ? st.fmean[k] : f[k];
    bump(st.W, k, lr * sign * (f[k] - m));
  }
}
function observe(st, loop) {
  /* running mean of shown loops' features, the baseline for likes and dislikes */
  st.n = (st.n || 0) + 1;
  const a = Math.max(0.05, 1 / st.n);
  for (const k in loop.f) { if (!isFinite(loop.f[k])) continue; st.fmean[k] = !isFinite(st.fmean[k]) ? loop.f[k] : st.fmean[k] * (1 - a) + loop.f[k] * a; }
}
function learnVerdict(ctx, loop, sign, strength, opt) {
  const st = ctx.st, s = sign * (strength || 1);
  learnFeatures(st, loop.f, s, LR * 1.2);
  bump(st.strat, loop.strat, 0.35 * s, 3);
  const chs = loop.shapes.map(x => chordFromShape(ctx, x)).filter(Boolean);
  chs.forEach(c => { if (!(opt && opt.noShapes)) bump(st.shapes, c.sig, 0.5 * s, 3); bump(st.types, typeKey(c), 0.25 * s, 3); });
  const L = loop.plan, n = L.length;
  L.forEach((l, i) => bump(st.trans, l + '>' + L[(i + 1) % n], 0.3 * s, 3));
  if (!(ctx.quiet)) logEv(st, { t: Date.now(), k: sign > 0 ? 'like' : 'dislike', w: strength || 1, s: loop.shapes.join(' '), st: loop.strat, tn: ctx.T.join('-'), key: ctx.key, src: loop.src ? loop.src.song : undefined });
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
  if (!(ctx.quiet)) logEv(st, { t: Date.now(), k: 'critique', x: String(text).slice(0, 300), s: loop.shapes.join(' '), st: loop.strat, h: heardText(parsed, loop.shapes.length), tn: ctx.T.join('-'), key: ctx.key });
}
/* an exact edit is the clearest signal there is: the new shape is wanted, the old one was not */
function learnEdit(ctx, before, after, edits) {
  const st = ctx.st;
  (edits.done || []).forEach(e => {
    const a = chordFromShape(ctx, before.shapes[e.i]), b = chordFromShape(ctx, after.shapes[e.i]);
    if (b) { bump(st.shapes, b.sig, 1.2, 3); bump(st.types, typeKey(b), 0.3, 3); }
    if (a) { bump(st.shapes, a.sig, -0.5, 3); }
  });
  if (!(ctx.quiet)) logEv(st, { t: Date.now(), k: 'edit', s: before.shapes.join(' '), s2: after.shapes.join(' '), x: (edits.done || []).map(e => e.text).join('; '), tn: ctx.T.join('-'), key: ctx.key });
}
/* the key a set of shapes sits in best: most sounding notes in the scale, home chord on the first or last bass */
function keyOfShapes(T, shapes) {
  const cnt = new Array(12).fill(0), basses = [];
  shapes.forEach(sh => {
    const fr = typeof sh === 'string' ? parseShape(sh) : sh;
    const ms = fr.map((f, s) => f == null ? null : T[s] + f).filter(m => m != null);
    if (!ms.length) return;
    ms.forEach(m => cnt[pc(m)]++);
    basses.push(pc(Math.min.apply(null, ms)));
  });
  let best = null;
  for (let t = 0; t < 12; t++) for (const minor of [false, true]) {
    const frame = minor ? pc(t + 3) : t;
    let s = 0;
    for (let p = 0; p < 12; p++) s += cnt[p] * (MAJOR.includes(pc(p - frame)) ? 1 : -1.5);
    if (basses[0] === t) s += 3; if (basses[basses.length - 1] === t) s += 1.5;
    const third = cnt[pc(t + (minor ? 3 : 4))], other = cnt[pc(t + (minor ? 4 : 3))];
    s += third > other ? 1 : -1;
    if (!best || s > best.s) best = { s, key: { tonic: t, minor } };
  }
  return best ? best.key : guessKey(T);
}
function keyFromText(txt) {
  const m = /^\s*([A-G])([#b]?)\s*(major|minor|m(?!aj))?/i.exec(String(txt || ''));
  if (!m) return null;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
  return { tonic: pc(base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0)), minor: !!m[3] && /^m/i.test(m[3]) && !/major/i.test(m[3]) };
}
/* Learn button: start the learned weights again from zero and replay everything Ben has done, plus his own saved progressions.
   sources = { log: [...events], progs: [{shapes, notes:[midi], key?}], verdicts: [{shapes, notes, sign}] } */
function relearn(st, sources, progress) {
  const fresh = newState();
  fresh.fmean = st.fmean || {}; fresh.n = st.n || 0; fresh.log = (st.log || []).slice();
  const ctxs = new Map();
  const ctxFor = (notes, key) => {
    const k = notes.join('-') + '|' + key.tonic + (key.minor ? 'm' : '');
    if (!ctxs.has(k)) ctxs.set(k, context({ notes }, key, fresh));
    const c = ctxs.get(k); c.st = fresh; c.quiet = true; return c;
  };
  const asLoop = (ctx, shapes, strat) => {
    const chs = shapes.map(x => chordFromShape(ctx, x));
    if (chs.some(c => !c) || chs.length < 2) return null;
    return { shapes: chs.map(c => c.shape), plan: chs.map(c => c.label), f: features(chs, fresh), strat: strat || 'melody' };
  };
  const n = { like: 0, dislike: 0, critique: 0, edit: 0, prog: 0, verdict: 0, skipped: 0 };
  const fallbackT = sources.notes;
  const evs = (sources.log || []).slice().sort((a, b) => (a.t || 0) - (b.t || 0));
  const PASSES = 2;
  let n1 = null;
  for (let pass = 0; pass < PASSES; pass++) {
  if (pass === 1) { n1 = JSON.parse(JSON.stringify(n)); fresh.st_pass = 1; }
  evs.forEach(e => {
    try {
      const T = e.tn ? e.tn.split('-').map(Number) : fallbackT;
      if (!T || !e.s) { n.skipped++; return; }
      const key = e.key && e.key.tonic != null ? e.key : keyOfShapes(T, e.s.split(' '));
      const ctx = ctxFor(T, key);
      const loop = asLoop(ctx, e.s.split(' '), e.st);
      if (!loop) { n.skipped++; return; }
      if (e.k === 'like' || e.k === 'dislike') { learnVerdict(ctx, loop, e.k === 'like' ? 1 : -1, e.w || 1); n[e.k]++; }
      else if (e.k === 'critique' && e.x) { learnCritique(ctx, loop, parseCritique(e.x, loop.shapes.length, ctx.all && chordNames(ctx, loop)), e.x); n.critique++; }
      else if (e.k === 'compare' && e.l) {
        const losers = e.l.map(x => asLoop(ctx, x.split(' '))).filter(Boolean);
        if (losers.length) { learnCompare(ctx, loop, losers, e.x); n.compare = (n.compare || 0) + 1; }
      } else if (e.k === 'edit' && e.s2) {
        const after = e.s2.split(' '), done = [];
        after.forEach((x, i) => { if (x !== loop.shapes[i]) done.push({ i }); });
        learnEdit(ctx, loop, { shapes: after }, { done }); n.edit++;
      } else n.skipped++;
    } catch (err) { n.skipped++; }
    if (progress) progress();
  });
  (sources.verdicts || []).forEach(v => {
    try {
      const key = v.key || keyOfShapes(v.notes, v.shapes);
      const ctx = ctxFor(v.notes, key);
      const loop = asLoop(ctx, v.shapes, 'melody');
      if (!loop) { n.skipped++; return; }
      learnVerdict(ctx, loop, v.sign, 0.8); n.verdict++;
    } catch (err) { n.skipped++; }
  });
  (sources.progs || []).forEach(pr => {
    try {
      const shapes = pr.shapes.filter(Boolean);
      if (shapes.length < 2) { n.skipped++; return; }
      const key = keyFromText(pr.key) || keyOfShapes(pr.notes, shapes);
      const ctx = ctxFor(pr.notes, key);
      const loop = asLoop(ctx, shapes, 'melody');
      if (!loop) { n.skipped++; return; }
      /* the progressions Ben wrote himself are the strongest example of what he wants, accepted engine loops next.
         The engine learns their moves and feel (chord-to-chord steps, root motion, voice movement, chord types), not their exact shapes. */
      const w = pr.own ? 3 : 1.8;
      learnVerdict(ctx, loop, 1, w, { noShapes: true });
      learnStyle(fresh, ctx, loop, w);
      n.prog++; if (pr.own) n.own = (n.own || 0) + 1;
    } catch (err) { n.skipped++; }
  });
  }
  /* two passes over everything: each reaction was a small step when it happened; going through the whole history twice
     lets old and new reactions settle against each other instead of the latest one winning */
  delete fresh.st_pass;
  const counts = n1 || n;
  fresh.learnedAt = Date.now(); fresh.learnedFrom = counts;
  /* what changed against the weights before this run */
  const shifts = [];
  for (const k in Object.assign({}, fresh.W, st.W || {})) { const d = fin(fresh.W[k]) - fin(st.W && st.W[k]); if (Math.abs(d) >= 0.05) shifts.push({ k, d, t: W_TEXT[k] || k, now: fin(fresh.W[k]) }); }
  for (const k in Object.assign({}, fresh.C, st.C || {})) { const d = fin(fresh.C[k]) - fin(st.C && st.C[k]); if (Math.abs(d) >= 0.05) shifts.push({ k, d, t: C_TEXT[k] || k, now: fin(fresh.C[k]) }); }
  shifts.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  return { st: fresh, counts, shifts: shifts.slice(0, 6) };
}
/* ---------- compare mode: one loop in four versions ---------- */
function variants(ctx, loop, n) {
  n = n || 4;
  const st = ctx.st, plan = loop.plan, mood = loop.mood || 'any';
  const M = MOODS[mood] || MOODS.any;
  const out = [{ strat: loop.strat, shapes: loop.shapes.slice(), names: loop.names.slice(), plan: plan.slice(), f: loop.f, how: 'the version you have now' }];
  const seen = new Set([loop.shapes.join(' ')]);
  const tries = [['melody', 'a tune on the top string'], ['walk', 'a walking bass'], ['strum', 'big full strums'], ['pedal', 'one bass note held under everything'], ['high', 'up the neck with open strings ringing'], ['anchor', 'the top strings held still']];
  for (const [strat, how] of tries) {
    if (out.length >= n) break;
    const opts = { strat, ov: Object.assign({}, M.W, stratW(strat)), chordAll: M.C };
    if (strat === 'pedal') {
      const pb = ctx.T[0];
      if (![0, 7].includes(pc(pb - frameTonic(ctx.key)))) continue;
      opts.pedalBass = pb; opts.ov = Object.assign({}, opts.ov, { bass: -wget(st, 'bass'), bdist: -wget(st, 'bdist'), pedal: 1.5 }); opts.chordAll = Object.assign({}, M.C, { rootpos: -0.7 });
    }
    const v = voice(plan, ctx, opts);
    const pickV = v.find(c => out.every(o => c.chs.filter((x, i) => x.shape !== o.shapes[i]).length >= 2));
    if (!pickV) continue;
    seen.add(pickV.chs.map(x => x.shape).join(' '));
    const pk = pack(Object.assign({}, pickV, { strat, plan }), ctx, mood);
    pk.how = how; out.push(pk);
  }
  return out;
}
/* Ben picked one version over the others, the clearest signal there is. Each (winner, loser) pair moves the weights toward the winner */
function learnCompare(ctx, winner, losers, why) {
  const st = ctx.st, lr = 0.3;
  const cw = winner.shapes.map(x => chordFromShape(ctx, x)).filter(Boolean);
  const fw = features(cw, st);
  losers.forEach(l => {
    const cl = l.shapes.map(x => chordFromShape(ctx, x)).filter(Boolean);
    const fl = features(cl, st);
    for (const k in W0) if (isFinite(fw[k]) && isFinite(fl[k])) bump(st.W, k, lr * (fw[k] - fl[k]) / losers.length);
    for (const k in C0) {
      const a = cw.reduce((t, c) => t + fin(c.f[k]), 0) / Math.max(1, cw.length), b = cl.reduce((t, c) => t + fin(c.f[k]), 0) / Math.max(1, cl.length);
      bump(st.C, k, lr * 0.8 * (a - b) / losers.length);
    }
    if (l.strat && l.strat !== winner.strat) bump(st.strat, l.strat, -0.15, 3);
    cl.forEach(c => { if (!cw.some(w => w.sig === c.sig)) bump(st.types, typeKey(c), -0.08, 3); });
  });
  if (winner.strat) bump(st.strat, winner.strat, 0.3, 3);
  cw.forEach(c => bump(st.types, typeKey(c), 0.2, 3));
  if (why && String(why).trim()) {
    /* the reason he gives: the aspects he names get pushed the way he said */
    const p = parseCritique(why, winner.shapes.length, winner.names);
    const o = aspectOverrides(p.aspects, 1);
    for (const k in o.W) bump(st.W, k, LR * 0.6 * o.W[k]);
    for (const k in o.C) bump(st.C, k, LR * 0.6 * o.C[k]);
  }
  if (!ctx.quiet) logEv(st, { t: Date.now(), k: 'compare', s: winner.shapes.join(' '), st: winner.strat, l: losers.map(l => l.shapes.join(' ')), x: why ? String(why).slice(0, 300) : undefined, tn: ctx.T.join('-'), key: ctx.key });
}
/* Ben's style: how often each kind of root move appears in his progressions, plus what to avoid copying */
function learnStyle(st, ctx, loop, w) {
  const S = st.style = st.style || { mot: {}, n: 0, plans: {}, sigs: {} };
  const L = loop.plan, n = L.length;
  L.forEach((l, i) => { const m = motionOf(l, L[(i + 1) % n]); const k = m ? m[0] : (l === L[(i + 1) % n] ? 'hold' : 'outside'); S.mot[k] = (S.mot[k] || 0) + w; S.n += w; });
  for (let r = 0; r < n; r++) S.plans[L.slice(r).concat(L.slice(0, r)).join(' ')] = 1;
  loop.shapes.forEach(sh => { const c = chordFromShape(ctx, sh); if (c) S.sigs[c.sig] = 1; });
}
function styleScore(seq, st) {
  const S = st && st.style;
  if (!S || !S.n) return 0;
  const n = seq.length;
  let v = 0;
  seq.forEach((l, i) => { const m = motionOf(l, seq[(i + 1) % n]); const k = m ? m[0] : 'outside'; v += ((S.mot[k] || 0) / S.n - 1 / 7) * 3; });
  v /= n;
  if (S.plans[seq.join(' ')]) v -= 1.2; /* learn from his loops, don't hand them back */
  return v;
}
function chordNames(ctx, loop) { return loop.shapes.map(x => { const c = chordFromShape(ctx, x); return c ? c.name : ''; }); }
/* older versions could store NaN after a feature was added; clear those */
function cleanState(st) {
  ['W', 'C', 'fmean', 'strat', 'shapes', 'types', 'trans'].forEach(g => { const o = st[g] || {}; for (const k in o) if (!isFinite(o[k])) delete o[k]; });
  return st;
}
function logEv(st, e) { st.log = st.log || []; st.log.push(e); if (st.log.length > 250) st.log.splice(0, st.log.length - 250); }

/* plain-language summary of what changed from the starting weights */
const W_TEXT = {
  func: 'following functional harmony (circle of fifths, cadences)', style: 'moves like the progressions you wrote',
  expect: 'familiar chord changes', surp: 'one surprising change', novel: 'unusual chord changes overall', vl: 'small moves between chords (more negative = smoother)', roof: 'a top note that never moves (negative = avoid)',
  melody: 'a top note that moves like a tune', bass: 'a bass that walks', bdist: 'a different bass note on every chord', contrary: 'bass and top moving in opposite directions',
  susp: 'a note that hangs over and resolves', common: 'shared notes between chords', tension: 'building tension toward the end', pull: 'the last chord pulling back to the first',
  hand: 'hand jumps along the neck (negative = avoid)', borrow: 'a chord from outside the key', minor: 'minor chords', chordQ: 'chord quality', minQ: 'no weak chord',
  variety: 'different chord types', power: 'full, many-string chords', pedal: 'one bass note under everything', high: 'high top notes', tonic: 'reaching the home chord'
};
const C_TEXT = {
  inner: 'a muted string in the middle (negative = avoid)', strum: 'full chords you can strum across', clarity: 'a clear chord with one colour note', fam: 'familiar chord types', lib: 'chords known to work in this tuning',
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
  learnVerdict, learnCritique, learnEdit, relearn, cleanState, variants, learnCompare, setUserChords, harmony, foundationOf, keyOfShapes, keyFromText, observe, newState, summary, chordFromShape, features, scoreLoop, explain, STRATS, MOODS, LABEL_PLAIN,
  W0, C0, shapeText, parseShape, describeChanges, _internal: { tp, surprisal, CORPUS, TRANS: () => TRANS, voice, planScore, samplePlans }
};
if (typeof module !== 'undefined' && module.exports) module.exports = API; else window.GEngine = API;
})();
