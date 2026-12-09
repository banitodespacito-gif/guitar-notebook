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
  if (CTX && CTX.ck === ck) { CTX.st = eng().st; return CTX; }
  CTX = E.context({ notes: t.notes }, k, eng().st);
  CTX.ck = ck;
  return CTX;
}
function bucket(t, k) {
  const c = eng().cur, ck = ctxKey(t, k);
  return (c[ck] = c[ck] || { loops: [] });
}
const cur = L => L.versions[L.v];
const asEngineLoop = L => Object.assign({ strat: L.strat, mood: L.mood, src: cur(L).src || null }, cur(L));
function asProg(L, t) {
  const V = cur(L);
  const items = V.shapes.map((s, i) => { const frets = parseShape(s); return { k: uid('k'), name: V.names[i], frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), beats: 4, ref: null }; });
  return { id: L.id, name: 'Loop', items, tuning: snapTuning(t), capo: 0, bpm: L.bpm || 66 };
}

let player = null, busy = false, showLearn = false;
function viewEngine() {
  const t = tuningNow(), k = keyFor(t), P = eng().prefs;
  const mood = P.mood || 'any';
  const b = bucket(t, k);
  const loops = b.loops.filter(L => L.verdict !== 'dislike');
  const sum = E.summary(eng().st);
  const tunOpts = G.tunings().map(x => `<option value="${esc(x.id)}" ${x.id === t.id ? 'selected' : ''}>${esc(G.tLabel(x))}</option>`).join('');
  main().innerHTML = `<div class="page">
    <header class="ph"><div><h1>Progressions</h1><p class="muted">The engine builds loops, you critique them, it learns</p></div></header>
    ${G.progTabs('engine')}
    <section class="eg-ctl">
      <label class="fld"><span class="small muted">Tuning</span><select id="egTun">${tunOpts}</select></label>
      <div class="eg-key">
        <label class="fld"><span class="small muted">Key</span><select id="egKey">${KEYS.map((n, i) => `<option value="${i}" ${i === k.tonic ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="fld"><span class="small muted">&nbsp;</span><select id="egMode"><option value="0" ${!k.minor ? 'selected' : ''}>major</option><option value="1" ${k.minor ? 'selected' : ''}>minor</option></select></label>
      </div>
      <div class="fld"><span class="small muted">Mood</span><div class="eg-moods" role="radiogroup" aria-label="Mood">${Object.keys(MOOD_NAMES).map(m => `<button type="button" role="radio" aria-checked="${m === mood}" class="tag ${m === mood ? 'on' : ''}" data-mood="${m}">${MOOD_NAMES[m]}</button>`).join('')}</div></div>
      <div class="row gap wrap"><button type="button" class="btn primary" id="egGo">${loops.length ? 'Make new loops' : 'Make loops'}</button>
        <span class="small muted">${loops.some(L => L.verdict === 'like') ? 'Loops you liked stay. The rest are replaced.' : 'Shapes are string 6 to string 1, no capo.'}</span></div>
    </section>
    <div id="egList">${loops.length ? `<ul class="plist">${loops.map((L, i) => card(L, i, t, k)).join('')}</ul>` : `<div class="empty"><p>No loops yet for ${esc(G.tLetters(t.notes))} in ${esc(E.keyLabel(k))}. Press Make loops.</p></div>`}</div>
    <details class="eg-learn" ${showLearn ? 'open' : ''} id="egLearn"><summary>What the engine has learned (${sum.events} reactions)</summary>
      ${learnHtml(sum)}
      <div class="row gap wrap"><button type="button" class="btn ghost sm" id="egReset">Forget everything it learned</button></div>
    </details>
  </div>`;
  bind(t, k);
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
      <div class="eg-cbox"><textarea id="cr-${L.id}" data-crit="${L.id}" rows="2" placeholder="Type or press the mic. Example: the fourth chord isn't powerful enough"></textarea>
        <button type="button" class="btn ghost sm eg-mic" data-mic="${L.id}" aria-label="Speak your critique">Mic</button></div>
      ${V.heard ? `<p class="small muted eg-heard">Last critique: “${esc(V.critique || '')}”. Heard: ${esc(V.heard)}.</p>` : ''}
      <div class="row gap wrap"><button type="button" class="btn primary sm" data-fix="${L.id}">Fix it</button>
        <button type="button" class="btn ghost sm" data-like="${L.id}" ${L.verdict === 'like' ? 'disabled' : ''}>Like</button>
        <button type="button" class="btn ghost sm" data-dis="${L.id}">Not for me</button>
        ${L.saved ? `<a class="btn ghost sm" href="#p-${esc(L.saved)}">Open saved</a>` : `<button type="button" class="btn ghost sm" data-save="${L.id}">Save to My progressions</button>`}
        ${n > 1 ? `<button type="button" class="btn ghost sm" data-ver="${L.id}">${L.v > 0 ? 'Back to version ' + L.v : 'Forward to version ' + (L.v + 2)}</button>` : ''}</div>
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
      const res = E.generate(ctx, { mood: P.mood || 'any', count: 6, avoidPlans: keepL.map(L => cur(L).plan.join(' ')), avoidShapes: [] });
      res.forEach(r => E.observe(eng().st, r));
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
      E.learnCritique(ctx, before, r.parsed, text);
      if (r.praise) {
        L.verdict = 'like'; E.learnVerdict(ctx, before, 1, 0.6);
        cur(L).heard = r.heard; cur(L).critique = text;
        G.toast('Counted as a like. Nothing changed.');
      } else if (r.loop) {
        E.observe(eng().st, r.loop);
        L.versions = L.versions.slice(0, L.v + 1);
        L.versions.push({ shapes: r.loop.shapes, names: r.loop.names, plan: r.loop.plan, why: r.loop.why, f: r.loop.f, src: r.loop.src, changed: r.loop.changed, heard: r.heard, critique: text, at: Date.now() });
        L.v = L.versions.length - 1;
        if (L.versions.length > 8) { L.versions.splice(0, L.versions.length - 8); L.v = L.versions.length - 1; }
      } else G.toast('It heard: ' + r.heard + ', but found no different version. Try other words.');
      save();
    } catch (e) { console.error(e); G.toast('The engine hit an error: ' + e.message); }
    busy = false;
    viewEngine();
    const el = $(`[data-id="${L.id}"]`); if (el) el.scrollIntoView({ block: 'start' });
  }, 30);
}
let rec = null;
function mic(btn, ta) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { G.toast('Speech-to-text is not available in this browser. Tap the text box and use the mic key on your keyboard.'); ta.focus(); return; }
  if (rec) { try { rec.stop(); } catch (e) { /* already stopped */ } return; }
  const base = ta.value ? ta.value.trim() + ' ' : '';
  rec = new SR();
  rec.lang = navigator.language || 'en-US';
  rec.interimResults = true; rec.continuous = false;
  rec.onresult = ev => { let s = ''; for (let i = 0; i < ev.results.length; i++) s += ev.results[i][0].transcript; ta.value = base + s; };
  rec.onerror = ev => { G.toast(ev.error === 'not-allowed' ? 'Microphone or speech access was refused. On iPhone, Siri must be on for this. The keyboard mic key works too.' : 'Speech-to-text stopped: ' + ev.error); };
  rec.onend = () => { rec = null; btn.textContent = 'Mic'; btn.classList.remove('on'); };
  try { rec.start(); btn.textContent = 'Stop'; btn.classList.add('on'); } catch (e) { rec = null; G.toast('Could not start speech-to-text.'); }
}
function bind(t, k) {
  const P = eng().prefs;
  $('#egTun').onchange = e => { P.tuningId = e.target.value; save(); viewEngine(); };
  const setKey = () => { P.keys = P.keys || {}; P.keys[t.notes.join('-')] = { tonic: +$('#egKey').value, minor: $('#egMode').value === '1' }; save(); viewEngine(); };
  $('#egKey').onchange = setKey; $('#egMode').onchange = setKey;
  $('#egLearn').ontoggle = e => { showLearn = e.target.open; };
  $('#egReset').onclick = () => { if (!confirm('Forget every like, dislike and critique the engine has learned from? Your saved progressions stay.')) return; eng().st = E.newState(); CTX = null; save(); viewEngine(); G.toast('The engine starts fresh.'); };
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
    if (mc) { mic(mc, $(`[data-crit="${mc.dataset.mic}"]`)); return; }
    const fx = x.closest('[data-fix]');
    if (fx && !busy) { G.stopAll(); player = null; const L = find(fx.dataset.fix); fix(L, $(`[data-crit="${L.id}"]`).value, t, k); return; }
    const lk = x.closest('[data-like]');
    if (lk) { const L = find(lk.dataset.like); E.learnVerdict(getCtx(t, k), asEngineLoop(L), 1); L.verdict = 'like'; save(); G.toast('Liked. The engine leans this way now.'); viewEngine(); return; }
    const ds = x.closest('[data-dis]');
    if (ds) { G.stopAll(); player = null; const L = find(ds.dataset.dis); E.learnVerdict(getCtx(t, k), asEngineLoop(L), -1); L.verdict = 'dislike'; b.loops = b.loops.filter(q => q !== L); save(); G.toast('Removed. The engine leans away from it now.'); viewEngine(); return; }
    const sv = x.closest('[data-save]');
    if (sv) {
      const L = find(sv.dataset.save), V = cur(L), pr = asProg(L, t);
      const hist = L.versions.slice(1, L.v + 1).map((v, i) => `Version ${i + 2}, after "${v.critique}": ${v.changed}`);
      const notes = [V.why, E.STRATS[L.strat] ? 'How to play: ' + E.STRATS[L.strat].how : ''].concat(hist).concat([`Made by the progression engine in ${E.keyLabel(k)}, ${MOOD_NAMES[L.mood] || ''} mood. Shapes work at any capo; the chord names are for no capo.`]).filter(Boolean).join('\n\n');
      const p = G.save(Object.assign(G.newProg(), { name: 'Engine loop: ' + V.names.join(' '), items: pr.items, tuning: snapTuning(t), capo: 0, bpm: L.bpm || 66, key: E.keyLabel(k), tags: ['engine', (MOOD_NAMES[L.mood] || '').toLowerCase()].filter(Boolean), notes }));
      E.learnVerdict(getCtx(t, k), asEngineLoop(L), 1, 1.5);
      L.saved = p.id; L.verdict = 'like'; save();
      G.toast('Saved to My progressions.');
      viewEngine(); return;
    }
    const vr = x.closest('[data-ver]');
    if (vr) { const L = find(vr.dataset.ver); L.v = L.v > 0 ? L.v - 1 : Math.min(L.versions.length - 1, L.v + 1); save(); viewEngine(); return; }
  };
  $$('[data-crit]').forEach(ta => { ta.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { const L = find(ta.dataset.crit); fix(L, ta.value, t, k); } }; });
}
G.viewEngine = viewEngine;
}
