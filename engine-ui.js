/* Guitar notebook: the progression engine page (#engine).
   The engine itself is engine.js (window.GEngine). What it learns lives in settings.engine.st,
   so it travels with backups: { st: learning state, prefs, cur: { [tuning|key]: { loops } } } */
{
const G = window.G;
const E = window.GEngine;
const { $, $$, esc, uid, shapeText, parseShape, sounding, snapTuning, diagram, LIB } = G;
const main = () => $('#main');
const MOOD_NAMES = { any: 'Any', sad: 'Sad', bittersweet: 'Bittersweet', dreamy: 'Dreamy', bright: 'Bright', dark: 'Dark' };
const KEYS = E.NAMES;

function eng() {
  const s = LIB.settings;
  if (!s.engine) s.engine = { st: E.newState(), prefs: {}, cur: {} };
  if (!s.engine.st) s.engine.st = E.newState();
  if (!s.engine.cleaned) { E.cleanState(s.engine.st); s.engine.cleaned = 1; }
  s.engine.prefs = s.engine.prefs || {}; s.engine.cur = s.engine.cur || {};
  return s.engine;
}
const save = () => G.saveSettings();
function tuningNow() {
  const P = eng().prefs;
  const all = G.tunings();
  return all.find(t => t.id === P.tuningId) || G.current().tuning;
}
function keyFor(t) {
  const P = eng().prefs;
  P.keys = P.keys || {};
  return P.keys[t.notes.join('-')] || E.guessKey(t.notes);
}
const ctxKey = (t, k) => t.notes.join('-') + '|' + k.tonic + (k.minor ? 'm' : '');
let CTX = null;
function getCtx(t, k) {
  const ck = ctxKey(t, k);
  if (CTX && CTX.ck === ck) { CTX.st = eng().st; CTX.allowBorrow = !!eng().prefs.borrow; return CTX; }
  E.setUserChords(t.notes, G.all('chord').filter(c => c.tuning && c.tuning.notes && c.tuning.notes.join('-') === t.notes.join('-') && c.frets).map(c => shapeText(c.frets)));
  CTX = E.context({ notes: t.notes }, k, eng().st);
  CTX.ck = ck; CTX.allowBorrow = !!eng().prefs.borrow;
  return CTX;
}
function bucket(t, k) {
  const c = eng().cur, ck = ctxKey(t, k);
  return (c[ck] = c[ck] || { loops: [] });
}
const cur = L => L.versions[L.v];
const asEngineLoop = L => Object.assign({ strat: L.strat, mood: L.mood, src: cur(L).src || null }, cur(L));
function saveLoop(L, t, k) {
  const b = bucket(t, k), V = cur(L), pr = asProg(L, t);
  const hist = L.versions.slice(1, L.v + 1).map((v, i) => `Version ${i + 2}${v.critique ? `, after "${v.critique}"` : ''}: ${v.changed}`);
  const notes = [V.why, E.STRATS[L.strat] ? 'How to play: ' + E.STRATS[L.strat].how : ''].concat(hist).concat([`Made by the progression engine in ${E.keyLabel(k)}, ${MOOD_NAMES[L.mood] || ''} mood. Shapes work at any capo; the chord names are for no capo.`]).filter(Boolean).join('\n\n');
  const p = G.save(Object.assign(G.newProg(), { name: 'Engine loop: ' + V.names.join(' '), items: pr.items, tuning: snapTuning(t), capo: 0, bpm: L.bpm || 66, key: E.keyLabel(k), tags: ['engine', (MOOD_NAMES[L.mood] || '').toLowerCase()].filter(Boolean), notes }));
  E.learnVerdict(getCtx(t, k), asEngineLoop(L), 1, 1.5);
  L.saved = p.id; L.verdict = 'like';
  b.savedPlans = (b.savedPlans || []).concat([V.plan.join(' ')]); b.loops = b.loops.filter(q => q !== L); save();
  G.toast('Moved to My progressions.');
  return p;
}
/* what the Claude chat can do on this page */
function newLoopObj(r, strat) { return { id: uid('e'), strat: strat || r.strat, mood: r.mood || eng().prefs.mood || 'any', bpm: 66, v: 0, versions: [{ shapes: r.shapes, names: r.names, plan: r.plan, why: r.why, f: r.f, src: r.src || null, at: Date.now() }] }; }
G.engineApi = () => {
  const t = tuningNow(), k = keyFor(t), P = eng().prefs, b = bucket(t, k);
  const loops = () => b.loops.filter(L => L.verdict !== 'dislike');
  const byNum = n => loops()[n - 1];
  const desc = L => ({ number: loops().indexOf(L) + 1, shapes: cur(L).shapes, names: cur(L).names, numerals: cur(L).plan.map(l => E.displayLabel(l, k)), approach: E.STRATS[L.strat] ? E.STRATS[L.strat].name : L.strat, liked: L.verdict === 'like', versions: L.versions.length, last_critique: cur(L).critique || null });
  const done = () => { save(); viewEngine(); };
  return {
    context: () => ({ tuning: G.tLabel(t), tuning_notes: G.tLetters(t.notes), key: E.keyLabel(k), mood: P.mood || 'any', borrowed_chords_allowed: !!P.borrow, loops_on_screen: loops().map(desc),
      my_progressions: ownProgs().slice(0, 30).map(p => ({ name: p.name, written_by_ben: p.own, key: p.key, tuning: p.notes.map(n => E.NAMES[n % 12]).join(''), shapes: p.shapes.filter(Boolean) })),
      engine_learned: E.summary(eng().st).rows.slice(0, 8).map(r => (r.d > 0 ? 'wants more ' : 'wants less ') + r.t) }),
    findChords: (numeral, count, maxFret, fullOnly) => {
      const ctx = getCtx(t, k), want = String(numeral).trim();
      const lab = Object.keys(ctx.pools).find(l => l === want || E.displayLabel(l, k) === want) || null;
      if (!lab) return { error: 'No chords for ' + want + ' in ' + E.keyLabel(k) + '. Available: ' + Object.keys(ctx.pools).map(l => E.displayLabel(l, k)).join(' ') };
      let pool = ctx.pools[lab].filter(c => c.maxF <= maxFret && (!fullOnly || !c.f.inner));
      pool = pool.map(c => ({ c, s: E.scoreLoop ? chordRank(c) : 0 })).sort((a, b2) => b2.s - a.s).slice(0, Math.max(1, Math.min(15, count)));
      return { numeral: E.displayLabel(lab, k), chords: pool.map(x => ({ shape: x.c.shape, name: x.c.name, notes: x.c.sorted.map(m => E.noteName(m)).join(' '), strings: x.c.nStr, full: !x.c.f.inner, known_good: !!x.c.f.lib })) };
    },
    checkLoop: shapes => {
      const ctx = getCtx(t, k);
      const bad = shapes.filter(sh => { const f = parseShape(sh); return !f || f.length !== 6 || f.every(v => v == null); });
      if (bad.length) return { error: 'Not a valid shape: ' + bad.join(', ') + '. Use six characters from string 6 to 1, like x20000.' };
      const chs = shapes.map(sh => E.chordFromShape(ctx, sh));
      const sc = E.scoreLoop(chs, eng().st);
      return { chords: chs.map(c => ({ shape: c.shape, name: c.name, numeral: E.displayLabel(c.label, k), notes: c.sorted.map(m => E.noteName(m)).join(' '), muted_string_in_middle: !!c.f.inner, outside_key: !!c.loose || c.borrowed })), theory: E.harmony(chs.map(c => c.label), P.mood || 'any').notes, engine_score: +sc.s.toFixed(2), explanation: E.explain(chs, ctx, 'melody', sc.f, null) };
    },
    addLoop: (shapes, note) => {
      const ctx = getCtx(t, k);
      const chs = shapes.map(sh => E.chordFromShape(ctx, sh));
      if (chs.some(c => !c)) return { error: 'One of the shapes plays no notes.' };
      const sc = E.scoreLoop(chs, eng().st);
      const L = newLoopObj({ shapes: chs.map(c => c.shape), names: chs.map(c => c.name), plan: chs.map(c => c.label), why: 'From Claude: ' + note + ' ' + E.explain(chs, ctx, 'melody', sc.f, null).replace(/^[^.]*\. /, ''), f: sc.f }, 'claude');
      b.loops.unshift(L); done();
      return { added: true, number: 1, names: L.versions[0].names };
    },
    makeLoops: mood => {
      P.mood = mood || P.mood; const ctx = getCtx(t, k);
      const keepL = b.loops.filter(L => L.verdict === 'like');
      const res = E.generate(ctx, { mood: P.mood || 'any', allowBorrow: !!P.borrow, count: 4, avoidPlans: keepL.map(L => cur(L).plan.join(' ')).concat(b.savedPlans || []) });
      res.forEach(r => E.observe(eng().st, r));
      b.loops = res.map(r => newLoopObj(r)).concat(b.loops); done();
      return { loops_on_screen: loops().slice(0, res.length).map(desc) };
    },
    changeLoop: (n, instruction) => {
      const L = byNum(n); if (!L) return { error: 'There is no loop ' + n + '.' };
      const ctx = getCtx(t, k), before = asEngineLoop(L);
      const r = E.revise(ctx, before, instruction);
      if (r.undo) { if (L.v > 0) L.v--; done(); return { went_back: true, loop: desc(L) }; }
      if (!r.loop) return { changed: false, engine_heard: r.heard };
      if (r.edits && r.edits.done && r.edits.done.length) E.learnEdit(ctx, before, r.loop, r.edits);
      L.versions = L.versions.slice(0, L.v + 1);
      L.versions.push({ shapes: r.loop.shapes, names: r.loop.names, plan: r.loop.plan, why: r.loop.why, f: r.loop.f, src: r.loop.src, changed: r.loop.changed, heard: r.heard, critique: instruction, at: Date.now() });
      L.v = L.versions.length - 1; done();
      return { changed: true, engine_heard: r.heard, what_changed: r.loop.changed, loop: desc(L) };
    },
    feedback: (n, liked, reason) => {
      const L = byNum(n); if (!L) return { error: 'There is no loop ' + n + '.' };
      const ctx = getCtx(t, k), lp = asEngineLoop(L);
      E.learnVerdict(ctx, lp, liked ? 1 : -1, 1);
      if (reason) E.learnCritique(ctx, lp, E.parseCritique(reason, lp.shapes.length, lp.names), reason);
      if (liked) L.verdict = 'like';
      done(); return { learned: true };
    },
    saveLoop: n => { const L = byNum(n); if (!L) return { error: 'There is no loop ' + n + '.' }; const p = saveLoop(L, t, k); viewEngine(); return { saved: true, name: p.name }; }
  };
};
function chordRank(c) {
  let s = 0; for (const key in E.C0) s += (E.C0[key] + ((eng().st.C || {})[key] || 0)) * (isFinite(c.f[key]) ? c.f[key] : 0);
  return s + ((eng().st.shapes || {})[c.sig] || 0) * 0.5;
}
function progOf(shapes, names, t, bpm) {
  const items = shapes.map((s, i) => { const frets = parseShape(s); return { k: uid('k'), name: names[i], frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), beats: 4, ref: null }; });
  return { id: uid('pv'), name: 'Version', items, tuning: snapTuning(t), capo: 0, bpm: bpm || 66 };
}
function asProg(L, t) {
  const V = cur(L);
  const items = V.shapes.map((s, i) => { const frets = parseShape(s); return { k: uid('k'), name: V.names[i], frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), beats: 4, ref: null }; });
  return { id: L.id, name: 'Loop', items, tuning: snapTuning(t), capo: 0, bpm: L.bpm || 66 };
}

let player = null, busy = false, showLearn = false;
const COACH_URL = 'https://claude.ai/artifact/GJyf5MiGBFWECX1u7wDhkA';
/* everything the coach needs, as one pasteable code */
function coachCode() {
  const t = tuningNow(), k = keyFor(t), e = eng(), st = e.st;
  const pick = o => { const r = {}; for (const x in o || {}) if (isFinite(o[x]) && Math.abs(o[x]) >= 0.02) r[x] = +o[x].toFixed(3); return r; };
  const data = { v: 1, at: Date.now(), tuning: { name: G.tLabel(t), notes: t.notes }, key: k, mood: e.prefs.mood || 'any', borrow: !!e.prefs.borrow,
    progs: ownProgs().slice(0, 60).map(p => ({ n: p.name, own: p.own, key: p.key, t: p.notes, s: p.shapes })),
    chords: G.all('chord').filter(c => c.frets && c.tuning && c.tuning.notes.join('-') === t.notes.join('-')).slice(0, 120).map(c => shapeText(c.frets)),
    st: { W: pick(st.W), C: pick(st.C), strat: pick(st.strat), types: pick(st.types), style: st.style || null, fmean: pick(st.fmean) } };
  return btoa(unescape(encodeURIComponent(JSON.stringify(data))));
}
/* a loop sent back from the coach: #import-<code> */
G.importCoach = code => {
  try {
    const d = JSON.parse(decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/')))));
    const notes = d.t || tuningNow().notes;
    const tn = G.tunings().find(x => x.notes.join('-') === notes.join('-')) || { id: 't-coach', name: G.tLetters(notes), notes };
    const items = d.s.map((sh, i) => { const frets = parseShape(sh); return { k: uid('k'), name: (d.names || [])[i] || '', frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), beats: 4, ref: null }; });
    const p = G.save(Object.assign(G.newProg(), { name: d.n || 'Coach loop', items, tuning: snapTuning(tn), capo: 0, bpm: 66, key: d.key || '', tags: ['claude', 'coach'], notes: d.why || 'Written with the Claude coach.' }));
    G.toast('Added to My progressions.');
    location.hash = 'p-' + p.id;
  } catch (e) { console.error(e); G.toast('That coach link could not be read.'); location.hash = 'progressions'; }
};
const DRAFT = {};
const CMP = {}; /* loop id -> { vs: [4 versions], pick } */
function cmpHtml(L, t) {
  const c = CMP[L.id];
  return `<div class="eg-cmp"><p class="small"><b>Pick the version you like most</b> and say why. Comparing teaches the engine far more than a like.</p>
    <ol class="eg-cmpl">${c.vs.map((v, i) => `<li class="${c.pick === i ? 'on' : ''}">
      <div class="row gap wrap"><button type="button" class="btn ghost sm" data-cplay="${L.id}:${i}">Play</button><button type="button" class="btn sm ${c.pick === i ? 'primary' : 'ghost'}" data-cpick="${L.id}:${i}">${c.pick === i ? 'Picked' : 'This one'}</button><span class="small muted">${esc(v.how || '')}</span></div>
      <p class="mono small">${esc(v.shapes.join('  '))}</p><p class="small">${esc(v.names.join(' · '))}</p></li>`).join('')}</ol>
    <label class="small muted" for="cw-${L.id}">Why that one?</label>
    <div class="eg-cbox"><textarea id="cw-${L.id}" data-crit="cw-${L.id}" rows="2" placeholder="For example: the bass walks down and the chords ring out">${esc(DRAFT['cw-' + L.id] || '')}</textarea><button type="button" class="btn ghost sm eg-mic" data-mic="cw-${L.id}">Mic</button></div>
    <div class="row gap"><button type="button" class="btn primary sm" data-csub="${L.id}" ${c.pick == null ? 'disabled' : ''}>Teach the engine</button></div></div>`;
}
let autoTried = null; /* critique text per loop, kept when the page redraws */

/* ---------- Learn button: replay everything and take in Ben's own progressions ---------- */
function ownProgs() {
  return G.all('prog').map(p => ({
    name: p.name, key: p.key || null, own: !(p.tags || []).some(t => t === 'engine' || t === 'experimental' || t === 'claude'), stamp: p.id + ':' + (p.at || p.updated || p.created || ''),
    notes: (p.tuning && p.tuning.notes) || G.current().tuning.notes,
    shapes: (p.items || []).map(it => it && it.frets && it.frets.some(f => f != null) ? shapeText(it.frets) : null)
  })).filter(p => p.shapes.filter(Boolean).length >= 2);
}
function expVerdicts() {
  const ex = LIB.settings.exp || {}, out = [];
  (G.EXP || []).forEach(e => {
    const v = ex[e.id];
    /* accepted ones are already in My progressions, so only the turned-down ones count here */
    if (v && v.s === 'denied') out.push({ shapes: e.c.map(c => c[0]), notes: [38, 45, 50, 54, 57, 62], sign: -1 });
  });
  return out;
}
const progKey = () => ownProgs().map(p => p.stamp + ':' + p.shapes.join(' ')).sort().join('|');
function learnLine() {
  const e = eng(), L = e.learned, nP = ownProgs().length;
  if (!L) return `Press Learn and the engine goes through everything you have liked, turned down, critiqued and changed, plus your ${nP === 1 ? '1 saved progression' : nP + ' saved progressions'}, and rebuilds what it knows from all of it. Each reaction moves it a little the moment you make it. Learn is the deep version: it starts from zero and goes through your whole history twice, so old and new reactions settle against each other.`;
  const c = L.counts, since = (e.st.log || []).filter(x => x.t > L.at).length;
  const pl = (k, a, b) => k + ' ' + (k === 1 ? a : b);
  const bits = [[c.own || 0, 'progression you wrote', 'progressions you wrote'], [c.prog - (c.own || 0), 'accepted loop', 'accepted loops'], [c.like, 'like', 'likes'], [c.dislike, 'turn-down', 'turn-downs'], [c.critique, 'critique', 'critiques'], [c.edit, 'exact change', 'exact changes'], [c.verdict, 'turned-down Experimental loop', 'turned-down Experimental loops']].filter(x => x[0]).map(x => pl(x[0], x[1], x[2]));
  const when = new Date(L.at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `Last learned ${when} from ${bits.join(', ') || 'nothing yet'}.${since ? ` ${since} new reaction${since > 1 ? 's' : ''} since then, already counted; press Learn to fold them in again.` : ''}`;
}
function relearnAll() {
  const b = $('#egRelearn'); if (b) { b.disabled = true; b.textContent = 'Learning…'; }
  setBusy(true);
  setTimeout(() => {
    try {
      const e = eng();
      const r = E.relearn(e.st, { log: e.st.log || [], progs: ownProgs(), verdicts: expVerdicts(), notes: tuningNow().notes });
      e.st = r.st; e.learned = { at: Date.now(), counts: r.counts, progKey: progKey() }; CTX = null; save();
      const c = r.counts;
      G.toast(`Learned from ${c.own || 0} progressions you wrote, ${c.prog - (c.own || 0)} you accepted, and ${c.like + c.dislike + c.critique + c.edit + c.verdict} reactions.`);
    } catch (err) { console.error(err); G.toast('Learning hit an error: ' + err.message); }
    busy = false; viewEngine();
  }, 30);
}

/* ---------- speech: keeps listening until Stop is pressed ---------- */
let rec = null; /* { id, want, base, live, sr, fails, started } */
function critBox(id) { return $(`[data-crit="${id}"]`); }
function speechText() { return ((rec.base ? rec.base + ' ' : '') + rec.live).replace(/\s+/g, ' ').trim(); }
function showSpeech() {
  if (!rec) return;
  const txt = speechText();
  DRAFT[rec.id] = txt;
  const ta = critBox(rec.id); if (ta && ta.value !== txt) ta.value = txt;
  $$('[data-mic]').forEach(m => { const on = m.dataset.mic === rec.id; m.textContent = on ? 'Stop' : 'Mic'; m.classList.toggle('on', on); });
  let bar = $('#egListen');
  if (!bar) { bar = document.createElement('div'); bar.id = 'egListen'; bar.className = 'eg-listen'; document.body.appendChild(bar); bar.onclick = ev => { if (ev.target.closest('button')) stopSpeech(); }; }
  bar.innerHTML = `<span class="eg-dot" aria-hidden="true"></span><span class="small">Listening. It keeps going until you press Stop.</span><button type="button" class="btn sm">Stop</button>`;
}
function stopSpeech() {
  if (!rec) return;
  const r = rec; r.want = false;
  r.base = speechText(); r.live = '';
  DRAFT[r.id] = r.base;
  try { r.sr && r.sr.stop(); } catch (e) { /* already stopped */ }
  rec = null;
  const bar = $('#egListen'); if (bar) bar.remove();
  $$('[data-mic]').forEach(m => { m.textContent = 'Mic'; m.classList.remove('on'); });
  const ta = critBox(r.id); if (ta) ta.value = DRAFT[r.id] || '';
}
function startSession() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const r = rec; if (!r || !r.want) return;
  const sr = new SR();
  r.sr = sr; r.started = Date.now(); r.heardAny = false;
  sr.lang = navigator.language || 'en-US';
  /* short sessions restarted one after another work the same on iPhone and Android; one long session drops out on its own */
  sr.continuous = false; sr.interimResults = true;
  sr.onresult = ev => {
    if (rec !== r) return;
    let fin = '', live = '';
    for (let i = 0; i < ev.results.length; i++) { const t = ev.results[i][0].transcript; if (ev.results[i].isFinal) fin += t; else live += t; }
    r.heardAny = true;
    r.live = (fin + ' ' + live).trim();
    showSpeech();
  };
  sr.onerror = ev => {
    if (rec !== r) return;
    if (ev.error === 'not-allowed' || ev.error === 'service-not-allowed') {
      r.want = false; stopSpeech();
      G.toast('Microphone or speech access was refused. On iPhone, Siri must be on for this. The keyboard mic key works too.');
    }
    /* no-speech, aborted, network and audio-capture: onend restarts it */
  };
  sr.onend = () => {
    if (rec !== r) return;
    if (r.live) { r.base = speechText(); r.live = ''; }
    if (!r.want) return;
    r.fails = (!r.heardAny && Date.now() - r.started < 600) ? (r.fails || 0) + 1 : 0;
    if (r.fails > 8) { stopSpeech(); G.toast('Speech-to-text keeps stopping in this browser. The mic key on your keyboard works as well.'); return; }
    setTimeout(() => { if (rec === r && r.want) startSession(); }, r.fails ? 400 : 120);
  };
  try { sr.start(); } catch (e) { setTimeout(() => { if (rec === r && r.want) startSession(); }, 500); }
}
function mic(id) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const ta = critBox(id);
  if (!SR) { G.toast('Speech-to-text is not available in this browser. Tap the text box and use the mic key on your keyboard.'); if (ta) ta.focus(); return; }
  if (rec && rec.id === id) { stopSpeech(); return; }
  if (rec) stopSpeech();
  rec = { id, want: true, base: ((ta && ta.value) || DRAFT[id] || '').trim(), live: '', fails: 0 };
  showSpeech();
  startSession();
}
function viewEngine() {
  const t = tuningNow(), k = keyFor(t), P = eng().prefs;
  const mood = P.mood || 'any';
  const b = bucket(t, k);
  /* saved loops live in My progressions only; their chord orders are remembered so new batches don't repeat them */
  if (b.loops.some(L => L.saved)) { b.savedPlans = (b.savedPlans || []).concat(b.loops.filter(L => L.saved).map(L => cur(L).plan.join(' '))); b.loops = b.loops.filter(L => !L.saved); save(); }
  const loops = b.loops.filter(L => L.verdict !== 'dislike');
  const sum = E.summary(eng().st);
  const tunOpts = G.tunings().map(x => `<option value="${esc(x.id)}" ${x.id === t.id ? 'selected' : ''}>${esc(G.tLabel(x))}</option>`).join('');
  main().innerHTML = `<div class="page">
    <header class="ph"><div><h1>Progressions</h1><p class="muted">The engine builds loops, you critique them, it learns</p></div></header>
    ${G.progTabs('engine')}
    <section class="eg-learnbar">
      <button type="button" class="btn primary" id="egRelearn">Learn</button>
      <p class="small">${learnLine()}</p>
    </section>
    <details class="eg-claude"><summary>Ask Claude (free, on your Claude plan)</summary>
      <p class="small">The coach is a page on claude.ai, so it runs on your normal Claude usage at no extra cost. Copy your coach code here, open the coach, and paste it in once. Loops it writes come back here with one tap.</p>
      <div class="row gap wrap"><button type="button" class="btn primary sm" id="egCoachCopy">Copy coach code</button><a class="btn ghost sm" href="${COACH_URL}" target="_blank" rel="noopener">Open the coach</a></div>
      <textarea id="egCoachCode" class="mono small" rows="3" readonly hidden></textarea>
    </details>
    <section class="eg-ctl">
      <label class="fld"><span class="small muted">Tuning</span><select id="egTun">${tunOpts}</select></label>
      <div class="eg-key">
        <label class="fld"><span class="small muted">Key</span><select id="egKey">${KEYS.map((n, i) => `<option value="${i}" ${i === k.tonic ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="fld"><span class="small muted">&nbsp;</span><select id="egMode"><option value="0" ${!k.minor ? 'selected' : ''}>major</option><option value="1" ${k.minor ? 'selected' : ''}>minor</option></select></label>
      </div>
      <div class="fld"><span class="small muted">Mood</span><div class="eg-moods" role="radiogroup" aria-label="Mood">${Object.keys(MOOD_NAMES).map(m => `<button type="button" role="radio" aria-checked="${m === mood}" class="tag ${m === mood ? 'on' : ''}" data-mood="${m}">${MOOD_NAMES[m]}</button>`).join('')}</div></div>
      <label class="row gap small"><input type="checkbox" id="egBorrow" ${P.borrow ? 'checked' : ''}> Allow chords from outside the key (off: every chord stays in ${esc(E.keyLabel(k))})</label>
      <div class="row gap wrap"><button type="button" class="btn primary" id="egGo">${loops.length ? 'Make new loops' : 'Make loops'}</button>
        <span class="small muted">${loops.some(L => L.verdict === 'like') ? 'Loops you liked stay. The rest are replaced.' : 'Shapes are string 6 to string 1, no capo.'}</span></div>
    </section>
    <div id="egList">${loops.length ? `<ul class="plist">${loops.map((L, i) => card(L, i, t, k)).join('')}</ul>` : `<div class="empty"><p>No loops yet for ${esc(G.tLetters(t.notes))} in ${esc(E.keyLabel(k))}. Press Make loops.</p></div>`}</div>
    ${(b.old || []).length ? `<details class="eg-learn"><summary>Earlier loops (${b.old.length})</summary><p class="small muted">Loops replaced by Make new loops or turned down. Every version is kept.</p><ul class="eg-old">${b.old.map(L => `<li><span class="mono small">${esc(cur(L).shapes.join(' '))}</span> <span class="small">${esc(cur(L).names.join(' · '))}${L.versions.length > 1 ? ` · ${L.versions.length} versions` : ''}</span> <button type="button" class="btn ghost sm" data-bring="${L.id}">Bring back</button></li>`).join('')}</ul></details>` : ''}
    <details class="eg-learn" ${showLearn ? 'open' : ''} id="egLearn"><summary>What the engine has learned (${sum.events} reactions)</summary>
      ${learnHtml(sum)}
      <div class="row gap wrap"><button type="button" class="btn ghost sm" id="egReset">Forget everything it learned</button></div>
    </details>
  </div>`;
  bind(t, k);
  /* a progression was written, changed or accepted since the last learn: learn again on its own */
  const pk = progKey();
  if (!busy && pk && autoTried !== pk && (!eng().learned || eng().learned.progKey !== pk)) { autoTried = pk; relearnAll(); }
}
function learnHtml(sum) {
  if (!sum.events) return '<p class="small muted">Nothing yet. Every like, dislike, save and critique moves it. Critiques move it most.</p>';
  const rows = sum.rows.slice(0, 12).map(r => `<li>${r.d > 0 ? 'Wants more' : 'Wants less'}: ${esc(r.t)} <span class="mono small muted">${r.d > 0 ? '+' : ''}${r.d.toFixed(2)}</span></li>`).join('');
  const strat = sum.strat.filter(s => Math.abs(s.v) >= 0.1).map(s => `${esc(s.name)} ${s.v > 0 ? '+' : ''}${s.v.toFixed(1)}`).join(' · ');
  return `<ul class="eg-lrows">${rows || '<li class="muted">No big shifts yet.</li>'}</ul>
    ${strat ? `<p class="small">Approaches: ${strat}</p>` : ''}
    <p class="small muted">Shapes remembered: ${sum.liked} liked, ${sum.disliked} disliked. Shapes are remembered by the notes they sound, so a liked sound carries over to other tunings.</p>`;
}
function card(L, i, t, k) {
  const V = cur(L), n = L.versions.length;
  const strip = `<div class="pr-s">${V.shapes.map((s, j) => { const frets = parseShape(s); return `<button type="button" class="pr-c xp-c" data-chord="${L.id}:${j}" aria-label="Play ${esc(V.names[j])}">${diagram({ frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), capo: 0, tuning: t })}<span>${esc(V.names[j])}</span><span class="mono small muted">${esc(s)}</span></button>`; }).join('')}</div>`;
  const strat = E.STRATS[L.strat] ? E.STRATS[L.strat].name : '';
  return `<li class="prow xp eg ${L.verdict === 'like' ? 'liked' : ''}" data-id="${L.id}">
    <div class="pr-h"><b class="xp-n">Loop ${i + 1}</b><span class="muted small">${esc(strat)} · ${esc(MOOD_NAMES[L.mood] || '')}${n > 1 ? ` · version ${L.v + 1} of ${n}` : ''}${L.verdict === 'like' ? ' · liked' : ''}${L.saved ? ' · saved' : ''}</span>
      <span class="row gap"><button type="button" class="btn ghost sm" data-play="${L.id}">Play</button></span></div>
    ${strip}
    ${V.changed ? `<p class="eg-chg"><b>What changed.</b> ${esc(V.changed)}</p>` : ''}
    <p class="xp-why">${esc(V.why)}</p>
    <p class="small">${esc(E.STRATS[L.strat] ? E.STRATS[L.strat].how : '')}</p>
    <div class="eg-crit">
      <label class="small muted" for="cr-${L.id}">Your critique</label>
      <div class="eg-cbox"><textarea id="cr-${L.id}" data-crit="${L.id}" rows="2" placeholder="Type or press Mic. Exact: chord 2, string 3, fret 4. Or: the fourth chord isn't powerful enough">${esc(DRAFT[L.id] || '')}</textarea>
        <button type="button" class="btn ghost sm eg-mic ${rec && rec.id === L.id ? 'on' : ''}" data-mic="${L.id}" aria-label="Speak your critique">${rec && rec.id === L.id ? 'Stop' : 'Mic'}</button></div>
      ${V.heard ? `<p class="small muted eg-heard">Last critique: “${esc(V.critique || '')}”. Heard: ${esc(V.heard)}.</p>` : ''}
      ${CMP[L.id] ? cmpHtml(L, t) : ''}
      <div class="row gap wrap"><button type="button" class="btn primary sm" data-fix="${L.id}">Fix it</button>
        <button type="button" class="btn ghost sm" data-cmp="${L.id}">${CMP[L.id] ? 'Close the 4 versions' : 'Which version is best?'}</button>
        <button type="button" class="btn ghost sm" data-like="${L.id}" ${L.verdict === 'like' ? 'disabled' : ''}>Like</button>
        <button type="button" class="btn ghost sm" data-dis="${L.id}">Not for me</button>
        ${L.saved ? `<a class="btn ghost sm" href="#p-${esc(L.saved)}">Open saved</a>` : `<button type="button" class="btn ghost sm" data-save="${L.id}">Accept: move to My progressions</button>`}
        </div>
      ${n > 1 ? `<div class="row gap wrap eg-undo">${L.v > 0 ? `<button type="button" class="btn sm" data-undo="${L.id}">Undo: back to version ${L.v}</button>` : ''}${L.v < n - 1 ? `<button type="button" class="btn ghost sm" data-redo="${L.id}">Redo: version ${L.v + 2}</button>` : ''}</div>` : ''}
    </div>
  </li>`;
}
function setBusy(on, msg) {
  busy = on;
  const g = $('#egGo'); if (g) { g.disabled = on; if (msg) g.textContent = msg; }
  $$('[data-fix]').forEach(x => x.disabled = on);
}
function makeLoops(t, k) {
  const P = eng().prefs, b = bucket(t, k);
  setBusy(true, 'Finding chords and building loops…');
  setTimeout(() => {
    try {
      const ctx = getCtx(t, k);
      const keepL = b.loops.filter(L => L.verdict === 'like' || L.saved);
      const res = E.generate(ctx, { mood: P.mood || 'any', allowBorrow: !!P.borrow, count: 6, avoidPlans: keepL.map(L => cur(L).plan.join(' ')).concat(b.savedPlans || []), avoidShapes: [] });
      res.forEach(r => E.observe(eng().st, r));
      b.old = b.loops.filter(L => !keepL.includes(L)).concat(b.old || []).slice(0, 30);
      b.loops = keepL.concat(res.map(r => ({ id: uid('e'), strat: r.strat, mood: r.mood, bpm: 66, v: 0, versions: [{ shapes: r.shapes, names: r.names, plan: r.plan, why: r.why, f: r.f, src: r.src, at: Date.now() }] })));
      b.at = Date.now();
      save();
    } catch (e) { console.error(e); G.toast('The engine hit an error: ' + e.message); }
    busy = false;
    viewEngine();
  }, 30);
}
function fix(L, text, t, k) {
  text = (text || '').trim();
  if (!text) { G.toast('Type or say what you think first.'); return; }
  setBusy(true);
  const btn = $(`[data-fix="${L.id}"]`); if (btn) btn.textContent = 'Working…';
  setTimeout(() => {
    try {
      const ctx = getCtx(t, k);
      const before = asEngineLoop(L);
      const r = E.revise(ctx, before, text);
      if (r.undo) {
        if (L.v > 0) { L.v--; delete DRAFT[L.id]; G.toast('Back to version ' + (L.v + 1) + '.'); }
        else G.toast('This is already the first version of this loop.');
        save(); busy = false; viewEngine(); return;
      }
      if (r.edits && r.edits.done && r.edits.done.length && r.loop) E.learnEdit(ctx, before, r.loop, r.edits);
      if (!r.unclear) E.learnCritique(ctx, before, r.parsed, text);
      if (r.praise) {
        L.verdict = 'like'; E.learnVerdict(ctx, before, 1, 0.6);
        cur(L).heard = r.heard; cur(L).critique = text;
        G.toast('Counted as a like. Nothing changed.');
      } else if (r.loop) {
        E.observe(eng().st, r.loop);
        L.versions = L.versions.slice(0, L.v + 1);
        L.versions.push({ shapes: r.loop.shapes, names: r.loop.names, plan: r.loop.plan, why: r.loop.why, f: r.loop.f, src: r.loop.src, changed: r.loop.changed, heard: r.heard, critique: text, at: Date.now() });
        L.v = L.versions.length - 1;
        if (L.versions.length > 20) { L.versions.splice(0, L.versions.length - 20); L.v = L.versions.length - 1; }
        delete DRAFT[L.id];
      } else if (r.unclear || (r.edits && !r.loop)) G.toast('It heard ' + r.heard + '.');
      else G.toast('It heard: ' + r.heard + ', but found no different version. Try other words.');
      save();
    } catch (e) { console.error(e); G.toast('The engine hit an error: ' + e.message); }
    busy = false;
    viewEngine();
    const el = $(`[data-id="${L.id}"]`); if (el) el.scrollIntoView({ block: 'start' });
  }, 30);
}
function bind(t, k) {
  const P = eng().prefs;
  $('#egTun').onchange = e => { P.tuningId = e.target.value; save(); viewEngine(); };
  const setKey = () => { P.keys = P.keys || {}; P.keys[t.notes.join('-')] = { tonic: +$('#egKey').value, minor: $('#egMode').value === '1' }; save(); viewEngine(); };
  $('#egKey').onchange = setKey; $('#egMode').onchange = setKey;
  $('#egLearn').ontoggle = e => { showLearn = e.target.open; };
  $('#egReset').onclick = () => { if (!confirm('Forget every like, dislike and critique the engine has learned from? Your saved progressions stay.')) return; eng().st = E.newState(); eng().learned = null; CTX = null; save(); viewEngine(); G.toast('The engine starts fresh.'); };
  $('#egBorrow').onchange = e => { P.borrow = e.target.checked; save(); if (CTX) CTX.allowBorrow = P.borrow; };
  $('#egGo').onclick = () => { if (!busy) makeLoops(t, k); };
  const b = bucket(t, k);
  const find = id => b.loops.find(L => L.id === id);
  main().onclick = ev => {
    const x = ev.target;
    const m = x.closest('[data-mood]');
    if (m) { P.mood = m.dataset.mood; save(); $$('[data-mood]').forEach(c => { const on = c === m; c.classList.toggle('on', on); c.setAttribute('aria-checked', on); }); return; }
    const ch = x.closest('[data-chord]');
    if (ch) { const [id, j] = ch.dataset.chord.split(':'); const L = find(id); G.stopAll(); G.strum(sounding(parseShape(cur(L).shapes[+j]), t, 0)); return; }
    const pl = x.closest('[data-play]');
    if (pl) {
      const id = pl.dataset.play;
      if (player && player.id === id) { G.stopAll(); player = null; pl.textContent = 'Play'; return; }
      $$('[data-play]').forEach(q => q.textContent = 'Play');
      const L = find(id), li = pl.closest('.prow');
      const pp = G.playProg(asProg(L, t), i => { $$('.pr-c', li).forEach((c, j) => c.classList.toggle('playing', j === i)); if (i < 0) { pl.textContent = 'Play'; player = null; } });
      if (pp) { player = pp; pp.id = id; pl.textContent = 'Stop'; }
      return;
    }
    const mc = x.closest('[data-mic]');
    if (mc) { mic(mc.dataset.mic); return; }
    const fx = x.closest('[data-fix]');
    if (fx && !busy) { if (rec) stopSpeech(); G.stopAll(); player = null; const L = find(fx.dataset.fix); fix(L, $(`[data-crit="${L.id}"]`).value, t, k); return; }
    const lk = x.closest('[data-like]');
    if (lk) { const L = find(lk.dataset.like); E.learnVerdict(getCtx(t, k), asEngineLoop(L), 1); L.verdict = 'like'; save(); G.toast('Liked. The engine leans this way now.'); viewEngine(); return; }
    const ds = x.closest('[data-dis]');
    if (ds) { G.stopAll(); player = null; const L = find(ds.dataset.dis); E.learnVerdict(getCtx(t, k), asEngineLoop(L), -1); L.verdict = 'dislike'; b.loops = b.loops.filter(q => q !== L); b.old = [L].concat(b.old || []).slice(0, 30); save(); G.toast('Removed. The engine leans away from it now.'); viewEngine(); return; }
    const sv = x.closest('[data-save]');
    if (sv) { saveLoop(find(sv.dataset.save), t, k); viewEngine(); return; }
    if (false) {
      const L = null, V = null, pr = null;
      const hist = L.versions.slice(1, L.v + 1).map((v, i) => `Version ${i + 2}, after "${v.critique}": ${v.changed}`);
      const notes = [V.why, E.STRATS[L.strat] ? 'How to play: ' + E.STRATS[L.strat].how : ''].concat(hist).concat([`Made by the progression engine in ${E.keyLabel(k)}, ${MOOD_NAMES[L.mood] || ''} mood. Shapes work at any capo; the chord names are for no capo.`]).filter(Boolean).join('\n\n');
      const p = G.save(Object.assign(G.newProg(), { name: 'Engine loop: ' + V.names.join(' '), items: pr.items, tuning: snapTuning(t), capo: 0, bpm: L.bpm || 66, key: E.keyLabel(k), tags: ['engine', (MOOD_NAMES[L.mood] || '').toLowerCase()].filter(Boolean), notes }));
      E.learnVerdict(getCtx(t, k), asEngineLoop(L), 1, 1.5);
      L.saved = p.id; L.verdict = 'like';
      b.savedPlans = (b.savedPlans || []).concat([V.plan.join(' ')]); b.loops = b.loops.filter(q => q !== L); save();
      G.toast('Moved to My progressions.');
      viewEngine(); return;
    }
    const cm = x.closest('[data-cmp]');
    if (cm) { const L = find(cm.dataset.cmp); if (CMP[L.id]) delete CMP[L.id]; else { try { CMP[L.id] = { vs: E.variants(getCtx(t, k), asEngineLoop(L), 4), pick: null }; } catch (e) { console.error(e); G.toast('Could not build versions: ' + e.message); } if (CMP[L.id] && CMP[L.id].vs.length < 2) { delete CMP[L.id]; G.toast('The engine found no other good versions of this loop.'); } } viewEngine(); const el = $(`[data-id="${L.id}"]`); if (el) el.scrollIntoView({ block: 'start' }); return; }
    const cp = x.closest('[data-cplay]');
    if (cp) { const [id, i] = cp.dataset.cplay.split(':'); const L = find(id); const v = CMP[id].vs[+i]; G.stopAll(); const pp = G.playProg(progOf(v.shapes, v.names, t, L.bpm), () => {}); player = pp; return; }
    const ck = x.closest('[data-cpick]');
    if (ck) { const [id, i] = ck.dataset.cpick.split(':'); CMP[id].pick = +i; viewEngine(); const el = $(`[data-id="${id}"]`); if (el) el.scrollIntoView({ block: 'start' }); return; }
    const cs = x.closest('[data-csub]');
    if (cs) {
      const L = find(cs.dataset.csub), c = CMP[L.id], why = (($(`#cw-${L.id}`) || {}).value || '').trim();
      if (rec) stopSpeech();
      const w = c.vs[c.pick], losers = c.vs.filter((v, i) => i !== c.pick);
      E.learnCompare(getCtx(t, k), w, losers, why);
      if (c.pick !== 0) {
        L.versions = L.versions.slice(0, L.v + 1);
        L.versions.push({ shapes: w.shapes, names: w.names, plan: w.plan, why: w.why || cur(L).why, f: w.f, src: cur(L).src, changed: 'Picked out of four versions' + (why ? ': ' + why : '.'), heard: '', critique: '', at: Date.now() });
        L.v = L.versions.length - 1; if (w.strat) L.strat = w.strat;
      }
      delete CMP[L.id]; delete DRAFT['cw-' + L.id]; save();
      G.toast('Learned from your pick.' + (c.pick !== 0 ? ' The loop now uses that version.' : ''));
      viewEngine(); return;
    }
    const ud = x.closest('[data-undo]');
    if (ud) { const L = find(ud.dataset.undo); if (L.v > 0) L.v--; save(); viewEngine(); const el = $(`[data-id="${L.id}"]`); if (el) el.scrollIntoView({ block: 'start' }); return; }
    const rd = x.closest('[data-redo]');
    if (rd) { const L = find(rd.dataset.redo); if (L.v < L.versions.length - 1) L.v++; save(); viewEngine(); const el = $(`[data-id="${L.id}"]`); if (el) el.scrollIntoView({ block: 'start' }); return; }
    const bb = x.closest('[data-bring]');
    if (bb) { const i = b.old.findIndex(q => q.id === bb.dataset.bring); if (i >= 0) { const L = b.old.splice(i, 1)[0]; if (L.verdict === 'dislike') L.verdict = null; b.loops.unshift(L); save(); viewEngine(); G.toast('It is back at the top.'); } return; }
  };
  $('#egCoachCopy').onclick = async () => { const c = coachCode(); const ta = $('#egCoachCode'); ta.value = c; ta.hidden = false; try { await navigator.clipboard.writeText(c); G.toast('Coach code copied. Paste it into the coach.'); } catch (e) { ta.select(); G.toast('Select the code below and copy it.'); } };
  $('#egRelearn').onclick = () => { if (!busy) relearnAll(); };
  $$('[data-crit]').forEach(ta => { ta.oninput = () => { DRAFT[ta.dataset.crit] = ta.value; if (rec && rec.id === ta.dataset.crit) { rec.base = ta.value.trim(); rec.live = ''; } }; });
  $$('[data-crit]').forEach(ta => { ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { const L = find(ta.dataset.crit); fix(L, ta.value, t, k); } }; });
}
window.addEventListener('hashchange', () => { if (rec && location.hash !== '#engine') stopSpeech(); });
G.viewEngine = viewEngine;
G.stopSpeech = () => stopSpeech();
}
