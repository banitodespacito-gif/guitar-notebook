/* Guitar notebook: shell, routing, search, onboarding, import, backup, shortcuts */
{
const G = window.G;
const { $, $$, esc, uid, clone, fmtDate, tKey, tLetters, tLabel, pcName, snapTuning, LIB } = G;
const main = () => $('#main');
const NAV = [['home', 'Home'], ['progressions', 'Progressions'], ['chords', 'Chords'], ['riffs', 'Riffs'], ['collections', 'Collections'], ['tunings', 'Tunings'], ['tools', 'Tools']];

/* ---------- chrome ---------- */
function refreshChrome() {
  const { tuning, capo } = G.current();
  $$('.tunbtn').forEach(b => { b.innerHTML = `<span class="tb-n">${esc(tuning.name)}</span><span class="tb-l mono">${esc(tLetters(tuning.notes))}${capo ? ' · capo ' + capo : ''}</span>`; });
  const sec = (location.hash.slice(1) || 'home').split('-')[0];
  const map = { c: 'chords', p: 'progressions', experimental: 'progressions', engine: 'progressions', r: 'riffs', l: 'collections', new: '', calibrate: 'riffs' };
  let cur = map[sec] !== undefined ? map[sec] : sec;
  if (sec === 'new') { const k = location.hash.slice(5); cur = k === 'chord' ? 'chords' : k === 'prog' ? 'progressions' : 'riffs'; }
  $$('[data-nav]').forEach(a => a.setAttribute('aria-current', a.dataset.nav === cur ? 'page' : 'false'));
}
const STATUS = { saving: 'Saving…', saved: 'All changes saved', local: 'Saved on this device only', slow: 'Library is slow to answer', error: 'Could not save. Retrying on next change', full: 'Library storage is full', loading: 'Opening your library…' };
function showStatus(s) {
  $$('.status').forEach(el => { el.textContent = STATUS[s] || ''; el.dataset.s = s; });
}
G.refreshChrome = refreshChrome;

/* ---------- router ---------- */
function route() {
  if (LIB.mode === 'loading') return;
  G.stopAll && G.stopAll();
  G.stopRiffAudio && G.stopRiffAudio();
  G.keyTarget = null;
  main().onclick = null;
  let h = location.hash.slice(1);
  if (!h) h = LIB.settings.start || 'home';
  const live = [...LIB.items.values()].some(v => !v.deleted && v.kind !== 'tuning');
  if (!LIB.settings.onboarded && !live && h !== 'welcome') h = 'welcome';
  if (/^import-/.test(h) && G.importCoach) { G.importCoach(h.slice(7)); return; }
  const m = h.match(/^([cprl])-(.+)$/);
  try {
    if (m) ({ c: G.viewChord, p: G.viewProg, r: G.viewRiff, l: G.viewCollection })[m[1]](m[2]);
    else ({
      home: G.viewHome, chords: G.viewChords, progressions: G.viewProgs, experimental: G.viewExperimental, engine: G.viewEngine, riffs: G.viewRiffs, collections: G.viewCollections, tunings: G.viewTunings, tools: G.viewTools, calibrate: G.viewCalibrate,
      welcome: onboarding,
      'new-chord': () => G.viewChord(null, true), 'new-prog': () => G.viewProg(null, true), 'new-riff': () => G.viewRiff(null, 'riff'), 'new-tab': () => G.viewRiff(null, 'tab')
    }[h] || G.viewHome)();
  } catch (e) {
    console.error(e);
    main().innerHTML = `<div class="page"><div class="empty"><p class="lead">This view hit an error.</p><p class="muted small">${esc(e.message)}</p><a class="btn ghost" href="#home">Go home</a></div></div>`;
  }
  refreshChrome();
  document.body.classList.toggle('welcome', h === 'welcome');
  const mm = main(); if (mm && !/^[cprl]-|^new-/.test(h)) window.scrollTo(0, 0);
}
G.route = route;
window.addEventListener('hashchange', route);
LIB.listeners.add(kind => {
  /* refresh list views when data arrives from another device; editors keep their own state */
  const h = location.hash.slice(1) || 'home';
  if (/^[cprl]-|^new-|welcome/.test(h)) return;
  if (document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && main().contains(document.activeElement)) return;
  clearTimeout(G._rt); G._rt = setTimeout(route, 120);
});

/* ---------- search ---------- */
function openSearch() {
  if (G.dialogs.some(d => d.el.classList.contains('search'))) return;
  let kind = '', q = '', idx = 0, res = [];
  const d = G.dialog({ title: 'Search', body: `<input type="search" id="sq" placeholder="Try: sad daeac#e progression, 740000, dreamy chord" autofocus aria-label="Search everything">
    <div class="seg sm" id="sk">${[['', 'Everything'], ['prog', 'Progressions'], ['chord', 'Chords'], ['riff', 'Riffs'], ['col', 'Collections']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === kind}" data-k="${k}">${l}</button>`).join('')}</div>
    <ul class="sres" id="sres" role="listbox"></ul>
    <p class="small muted">Every word must match: name, tag, tuning, notes, shape or song. Enter opens the highlighted result.</p>` });
  d.el.classList.add('search');
  const draw = () => {
    const all = [...LIB.items.values()].filter(v => !v.deleted && v.kind !== 'tuning' && (!kind || v.kind === kind));
    res = (q ? all.filter(v => G.matches(v, q)) : all.sort((a, b) => b.updated - a.updated)).slice(0, 40);
    if (q) res.sort((a, b) => (G.title(b).toLowerCase().includes(q.toLowerCase()) ? 1 : 0) - (G.title(a).toLowerCase().includes(q.toLowerCase()) ? 1 : 0) || b.updated - a.updated);
    idx = Math.min(idx, Math.max(0, res.length - 1));
    $('#sres').innerHTML = res.length ? res.map((v, i) => `<li role="option" aria-selected="${i === idx}"><a href="${G.href(v)}" data-i="${i}"><span class="rk">${G.KIND_WORD[v.kind]}</span><b>${esc(G.title(v))}</b><span class="muted small">${v.tuning ? G.tuningLine(v) + ' · ' : ''}${(v.tags || []).slice(0, 4).map(esc).join(', ')}</span></a></li>`).join('') : `<li class="muted">Nothing matches "${esc(q)}".</li>`;
  };
  $('#sq').addEventListener('input', e => { q = e.target.value.trim(); idx = 0; draw(); });
  $('#sq').addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { idx = Math.min(res.length - 1, idx + 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(0, idx - 1); draw(); e.preventDefault(); }
    if (e.key === 'Enter' && res[idx]) { location.hash = G.href(res[idx]); d.close(); }
  });
  $('#sk').onclick = e => { const b = e.target.closest('[data-k]'); if (!b) return; kind = b.dataset.k; $$('#sk button').forEach(x => x.setAttribute('aria-checked', x === b)); draw(); $('#sq').focus(); };
  $('#sres').onclick = e => { if (e.target.closest('a')) d.close(); };
  draw();
}

/* ---------- Quiet Citadel import ---------- */
function seedInfo() {
  const S = window.GL_SEED || { chords: [], progs: [] };
  const byR = r => S.chords.filter(c => c.r === r).length;
  return { S, r1: byR(1), r2: byR(2), r3: byR(3), cleared: S.progs.filter(p => p.t === 'cleared').length, own: S.progs.filter(p => p.t === 'own').length };
}
function importChecks() {
  const i = seedInfo();
  return `<div class="checks">
    <label class="chk"><input type="checkbox" id="qcC" checked> ${i.S.chords.length} kept chords: ${i.r1} from round 1, ${i.r2} from round 2, ${i.r3} from round 3, with your rankings in their notes</label>
    <label class="chk"><input type="checkbox" id="qcA" checked> ${i.cleared} loops you cleared (Drift, Staircase, Front steps, Climb, Corner shop)</label>
    <label class="chk"><input type="checkbox" id="qcO" checked> ${i.own} loops you wrote on 4 December</label>
  </div><p class="small muted">All of these are DAEAC#E with capo 2, shapes counted from the capo. Anything already imported is skipped.</p>`;
}
function importQC(opt) {
  const { S } = seedInfo();
  const qcT = snapTuning(G.PRESETS.find(t => t.id === 't-daeace'));
  const have = new Set(G.all('chord').filter(c => tKey(c.tuning.notes) === tKey(qcT.notes) && c.capo === 2).map(c => G.shapeText(c.frets)));
  const haveP = new Set(G.all('prog').map(p => p.name));
  const lookup = {}; S.chords.forEach(c => lookup[c.s] = c);
  const toCh = c => {
    const frets = G.parseShape(c.s);
    const fingers = [...c.f].map(x => x === 'x' ? 0 : parseInt(x, 10) || 0);
    return { frets, fingers, fingersAuto: !fingers.some(Boolean), barres: [], pos: G.windowStart(frets) };
  };
  let nc = 0, np = 0;
  const base = Date.now() - 100000;
  if (opt.chords) S.chords.forEach((c, i) => {
    if (have.has(c.s)) return;
    const t = base + i * 10;
    G.save(Object.assign(G.newChord(), toCh(c), { name: c.n, tuning: clone(qcT), capo: 2, created: t, updated: t, tags: ['quiet citadel', 'round ' + c.r].concat(c.b ? ['borrowed'] : []),
      notes: `Sounding notes: ${c.p}.${c.rk ? ' Your ranking: ' + c.rk + '.' : ''} Kept in round ${c.r} of the Quiet Citadel chord votes.` }), { quiet: true, keepTime: true });
    nc++;
  });
  S.progs.forEach((p, i) => {
    if ((p.t === 'cleared' && !opt.cleared) || (p.t === 'own' && !opt.own) || haveP.has(p.n)) return;
    const t = base + 2000 + i * 10;
    G.save(Object.assign(G.newProg(), { name: p.n, tuning: clone(qcT), capo: 2, bpm: 66, created: t, updated: t, tags: ['quiet citadel', p.t === 'cleared' ? 'cleared' : 'own loop'],
      notes: p.t === 'cleared' ? 'One of the five loops you cleared in the Quiet Citadel rounds.' : 'Written on the Quiet Citadel site on 4 December 2026. It had no name there.',
      items: p.c.map(s => { const c = lookup[s]; const base2 = c ? toCh(c) : { frets: G.parseShape(s), fingers: [], fingersAuto: true, barres: [], pos: 0 }; return Object.assign({ k: uid('k'), name: c ? c.n : '', beats: 4, ref: null }, base2); }) }), { quiet: true, keepTime: true });
    np++;
  });
  G.LIB.listeners.forEach(fn => fn('all'));
  return { nc, np };
}
function importDialog() {
  G.dialog({ title: 'Import Quiet Citadel work', body: importChecks(), actions: [{ label: 'Cancel' }, {
    label: 'Import', kind: 'primary', fn: () => {
      const r = importQC({ chords: $('#qcC').checked, cleared: $('#qcA').checked, own: $('#qcO').checked });
      G.toast(`Imported ${r.nc} chords and ${r.np} progressions`); route();
    }
  }] });
}
G.importDialog = importDialog;

/* ---------- onboarding ---------- */
function onboarding() {
  const st = { t: LIB.settings.tuningId, capo: LIB.settings.capo, start: 'home' };
  main().innerHTML = `<div class="page welcome-page">
    <h1 class="wt">Your guitar notebook</h1>
    <p class="lead">Chords, progressions, riffs and recordings, each kept in the tuning you played it in.</p>
    <section class="ob"><h2 class="sh">Which tuning are you in right now?</h2>
      <div class="tcards" id="obT">${G.tunings().map(t => `<button type="button" class="tcard${t.id === st.t ? ' sel' : ''}" data-t="${esc(t.id)}" aria-pressed="${t.id === st.t}"><span class="tcn">${esc(t.name)}</span><span class="tcl mono">${t.notes.map(m => esc(pcName(m))).join(' ')}</span></button>`).join('')}
        <button type="button" class="tcard ghost" id="obCustom"><span class="tcn">Custom tuning</span><span class="tcl">Set each string</span></button></div>
      <label class="fld inline">Capo ${G.capoSelect(st.capo, 'obCapo')}</label>
      <p class="small muted">You can switch at any time from the tuning button. Saved work never changes when you do.</p></section>
    ${G.STANDALONE ? `<section class="ob"><h2 class="sh">Bring in your notebook from Claude?</h2>
      <p class="small">In the Claude version, open Library and backup, press Export library with recordings ticked, and save the file. Then pick that file here.</p>
      <div class="row gap wrap"><label class="btn ghost" for="obFile">Choose the backup file</label><input type="file" id="obFile" accept=".json,application/json" hidden><span class="small muted" id="obFileS"></span></div></section>`
      : `<section class="ob"><h2 class="sh">Bring in your earlier work?</h2>${importChecks()}</section>`}
    <section class="ob"><h2 class="sh">Open the notebook on</h2>
      <div class="seg" id="obS">${[['home', 'Home'], ['progressions', 'Progressions'], ['chords', 'Chords'], ['riffs', 'Riffs']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${k === st.start}" data-s="${k}">${l}</button>`).join('')}</div></section>
    <button type="button" class="btn primary lg" id="obGo">Start</button></div>`;
  $('#obT').onclick = e => {
    const b = e.target.closest('[data-t]');
    if (b) { st.t = b.dataset.t; $$('#obT .tcard').forEach(x => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', x === b); }); }
    if (e.target.closest('#obCustom')) G.editTuning(null, t => { st.t = t.id; LIB.settings.tuningId = t.id; onboarding(); });
  };
  $('#obCapo').onchange = e => st.capo = +e.target.value;
  if ($('#obFile')) $('#obFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    $('#obFileS').textContent = 'Reading…';
    try { const msg = await restoreFile(f); G.toast(msg); if ($('#obFileS')) $('#obFileS').textContent = msg + '. Press Start.'; } catch (er) { if ($('#obFileS')) $('#obFileS').textContent = 'That file could not be read: ' + er.message; }
  };
  $('#obS').onclick = e => { const b = e.target.closest('[data-s]'); if (!b) return; st.start = b.dataset.s; $$('#obS button').forEach(x => x.setAttribute('aria-checked', x === b)); };
  $('#obGo').onclick = () => {
    Object.assign(LIB.settings, { tuningId: st.t, capo: st.capo, start: st.start, onboarded: true });
    G.saveSettings();
    if (!G.STANDALONE) {
      const r = importQC({ chords: $('#qcC').checked, cleared: $('#qcA').checked, own: $('#qcO').checked });
      if (r.nc || r.np) G.toast(`Imported ${r.nc} chords and ${r.np} progressions`);
    }
    location.hash = st.start; route();
  };
}
G.onboarding = onboarding;

/* ---------- backup and settings ---------- */
function settingsDialog() {
  const n = k => G.all(k).length;
  const d = G.dialog({
    title: 'Library and backup', body: `
      <p>${n('chord')} chords, ${n('prog')} progressions, ${n('riff')} riffs, ${n('col')} collections, ${G.all('tuning').length} custom tunings.</p>
      <p class="small muted">${G.STANDALONE ? 'Saved in this browser on this device only. Export a backup now and then, and before clearing browser data.' : LIB.mode === 'db' ? 'Saved to this notebook\'s own storage on claude.ai, so it is the same on every device where you open it.' : 'Storage is not reachable here, so changes are kept in this browser only. Export a backup to keep them safe.'}</p>
      <p class="small muted" id="stUse"></p>
      <h3 class="sh sm">Backup</h3>
      <div class="row gap wrap"><button type="button" class="btn ghost" id="bkOut">Export library (.json)</button><label class="chk"><input type="checkbox" id="bkAud" checked> Include recordings and calibration takes (larger file)</label></div>
      <div class="row gap wrap"><label class="btn ghost" for="bkIn">Restore from a backup</label><input type="file" id="bkIn" accept=".json,application/json" hidden><span class="small muted">Adds items from the file. Where both have the same item, the newer edit wins.</span></div>
      <h3 class="sh sm">Start page</h3>
      <select id="stStart" aria-label="Start page">${[['home', 'Home'], ['progressions', 'Progressions'], ['chords', 'Chords'], ['riffs', 'Riffs']].map(([k, l]) => `<option value="${k}"${LIB.settings.start === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      ${G.STANDALONE ? '' : '<h3 class="sh sm">Earlier work</h3><button type="button" class="btn ghost" id="stImp">Import Quiet Citadel chords and loops</button>'}`
  });
  if (G.assets) G.assets.list().then(x => { const u = x.usage; $('#stUse') && ($('#stUse').textContent = `Recordings use ${(u.bytes / 1048576).toFixed(1)} MB of ${(u.maxBytes / 1048576).toFixed(0)} MB.`); }).catch(() => {});
  $('#stStart').onchange = e => { LIB.settings.start = e.target.value; G.saveSettings(); };
  if ($('#stImp')) $('#stImp').onclick = () => { d.close(); importDialog(); };
  $('#bkOut').onclick = async () => {
    const b = $('#bkOut'); b.disabled = true; b.textContent = 'Preparing…';
    try { await exportAll($('#bkAud').checked); } finally { b.disabled = false; b.textContent = 'Export library (.json)'; }
  };
  $('#bkIn').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    try { const msg = await restoreFile(f); d.close(); G.toast(msg); route(); }
    catch (er) { G.toast('That file could not be read as a backup: ' + er.message); }
  };
}
const blobToB64 = blob => new Promise((r, j) => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.onerror = () => j(fr.error); fr.readAsDataURL(blob); });
const b64ToBlob = (b64, type) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
/* everything in one file: library items, settings, calibration takes and the learnt settings, and optionally every stored file */
async function exportAll(withFiles) {
  const items = [...LIB.items.values()].map(v => clone(v));
  const out = { app: 'guitar-notebook', version: 2, exported: new Date().toString(), settings: clone(LIB.settings), items };
  if (G.db) {
    try {
      const snap = await G.db.collection('gl-calib').get();
      out.calib = []; (snap.docs || []).forEach(dd => { const v = dd.data(); if (dd.id === 'profile') out.calibProfile = v; else if (v && v.kind === 'take') out.calib.push(v); });
    } catch (e) { console.warn(e); }
  }
  if (withFiles) {
    out.audio = {};
    const ids = new Set();
    items.forEach(v => { if (v.audio) ids.add(v.audio.id); (v.recs || []).forEach(r => ids.add(r.id)); });
    (out.calib || []).forEach(k => { if (k.audio) ids.add(k.audio.id); if (k.an) ids.add(k.an.id); });
    for (const id of ids) { try { const bl = await G.assetBlob(id); out.audio[id] = { type: bl.type, b64: await blobToB64(bl) }; } catch (e) { console.warn(e); } }
  }
  const dt = new Date();
  G.download(`guitar-notebook-${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}.json`, JSON.stringify(out), 'application/json');
}
async function restoreFile(f) {
  const j = JSON.parse(await f.text());
  if (!j || !Array.isArray(j.items)) throw new Error('not a notebook backup');
  const files = j.audio || {}, moved = {};
  const keepFile = async id => {
    if (!id || !files[id] || !G.assets) return null;
    if (moved[id]) return moved[id];
    const r = await G.assets.upload(b64ToBlob(files[id].b64, files[id].type), { type: files[id].type || 'application/octet-stream' });
    return (moved[id] = r.id);
  };
  let added = 0, updated = 0, takes = 0;
  for (const v of j.items) {
    if (!v || !v.id || !G.COLS[v.kind]) continue;
    const cur = G.get(v.id);
    if (!cur) added++; else if ((v.updated || 0) > (cur.updated || 0)) updated++; else continue;
    if (v.audio && files[v.audio.id] && !(cur && cur.audio && cur.audio.id === v.audio.id)) {
      try { const nid = await keepFile(v.audio.id); if (nid) v.audio = Object.assign({}, v.audio, { id: nid }); } catch (er) { console.warn(er); }
    }
    if (Array.isArray(v.recs)) for (const r of v.recs) {
      const had = cur && (cur.recs || []).some(x => x.id === r.id);
      if (!had && files[r.id]) { try { const nid = await keepFile(r.id); if (nid) r.id = nid; } catch (er) { console.warn(er); } }
    }
    G.save(v, { keepTime: true, quiet: true });
  }
  if (G.db && Array.isArray(j.calib)) {
    let have = new Set();
    try { const snap = await G.db.collection('gl-calib').get(); (snap.docs || []).forEach(dd => have.add(dd.id)); } catch (e) {}
    for (const k of j.calib) {
      if (!k || !k.id || have.has(k.id)) continue;
      try {
        if (k.audio) { const nid = await keepFile(k.audio.id); if (nid) k.audio = Object.assign({}, k.audio, { id: nid }); }
        if (k.an) { const nid = await keepFile(k.an.id); if (nid) k.an = Object.assign({}, k.an, { id: nid }); }
        await G.db.doc('gl-calib/' + k.id).set(k); takes++;
      } catch (er) { console.warn(er); }
    }
    if (j.calibProfile && !have.has('profile')) { try { await G.db.doc('gl-calib/profile').set(j.calibProfile); G.reloadCalib && G.reloadCalib(); } catch (er) { console.warn(er); } }
  }
  if (!LIB.settings.onboarded && j.settings) { Object.assign(LIB.settings, j.settings, { onboarded: true }); G.saveSettings(); }
  G.LIB.listeners.forEach(fn => fn('all'));
  return `Restored: ${added} new, ${updated} updated${takes ? ', ' + takes + ' calibration takes' : ''}`;
}
G.exportAll = exportAll; G.restoreFile = restoreFile;
function shortcutsDialog() {
  const rows = [['/ or Ctrl K', 'Search everything'], ['C', 'New chord'], ['P', 'New progression'], ['R', 'Record or import a riff'], ['T', 'Write a tab'], ['1 to 7', 'Go to a section'], ['Ctrl Z, Ctrl Shift Z', 'Undo, redo in an editor'], ['Space', 'Play or stop in an editor or the metronome'], ['Alt Left, Alt Right', 'Move the focused chord in a progression'], ['Digits, arrows, Delete', 'Edit the selected tab note'], ['H P S B V', 'Hammer-on, pull-off, slide, bend, vibrato on the selected note'], ['?', 'This list']];
  G.dialog({ title: 'Keyboard shortcuts', body: `<table class="keys">${rows.map(r => `<tr><td class="mono">${esc(r[0])}</td><td>${esc(r[1])}</td></tr>`).join('')}</table>` });
}

/* ---------- keys ---------- */
document.addEventListener('keydown', e => {
  const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === 'Escape' && G.dialogs.length) { G.dialogs[G.dialogs.length - 1].close(); return; }
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); return; }
  if (G.dialogs.length && !(G.keyTarget && G.keyTarget.undo && mod)) return;
  if (typing) return;
  const kt = G.keyTarget;
  if (mod && e.key.toLowerCase() === 'z' && kt && kt.undo) { e.preventDefault(); e.shiftKey ? kt.redo() : kt.undo(); return; }
  if (mod && e.key.toLowerCase() === 'y' && kt && kt.redo) { e.preventDefault(); kt.redo(); return; }
  if (mod && e.key.toLowerCase() === 'a' && kt && kt.selectAll) { e.preventDefault(); kt.selectAll(); return; }
  if (mod || e.altKey) return;
  if (kt && kt.key && kt.key(e)) { e.preventDefault(); return; }
  if (e.key === ' ' && kt && kt.space && !/BUTTON|A/.test(e.target.tagName)) { e.preventDefault(); kt.space(); return; }
  const k = e.key.toLowerCase();
  if (k === '/') { e.preventDefault(); openSearch(); }
  else if (k === '?') shortcutsDialog();
  else if (k === 'c') location.hash = 'new-chord';
  else if (k === 'p') location.hash = 'new-prog';
  else if (k === 'r') location.hash = 'new-riff';
  else if (k === 't') location.hash = 'new-tab';
  else if (/^[1-7]$/.test(k)) location.hash = NAV[+k - 1][0];
});

/* ---------- boot ---------- */
function shell() {
  $('#rail').innerHTML = `<a class="brand" href="#home">Guitar notebook</a>
    <nav class="nav" aria-label="Sections">${NAV.map(([k, l]) => `<a href="#${k}" data-nav="${k}">${l}</a>`).join('')}</nav>
    <div class="rail-b">
      <button type="button" class="tunbtn" aria-label="Change current tuning"></button>
      <button type="button" class="srch" id="railSearch">Search <span class="kbd">/</span></button>
      <div class="row gap"><button type="button" class="lnk small" id="railLib">Library and backup</button><button type="button" class="lnk small" id="railKeys">Shortcuts</button></div>
      <p class="status small" aria-live="polite"></p>
    </div>`;
  $('#top').innerHTML = `<a class="brand" href="#home">Guitar notebook</a><button type="button" class="tunbtn" aria-label="Change current tuning"></button><button type="button" class="ib" id="topSearch" aria-label="Search">Search</button>`;
  $('#tabbar').innerHTML = [['home', 'Home'], ['progressions', 'Loops'], ['chords', 'Chords'], ['riffs', 'Riffs'], ['more', 'More']].map(([k, l]) => k === 'more' ? `<button type="button" id="moreBtn">${l}</button>` : `<a href="#${k}" data-nav="${k}">${l}</a>`).join('');
  document.addEventListener('click', e => {
    if (e.target.closest('.tunbtn')) G.pickCurrentTuning();
    if (e.target.closest('#railSearch,#topSearch')) openSearch();
    if (e.target.closest('#railLib')) settingsDialog();
    if (e.target.closest('#railKeys')) shortcutsDialog();
    if (e.target.closest('#moreBtn')) {
      const d = G.dialog({ title: 'More', sheet: true, body: `<div class="tlist">${[['collections', 'Collections'], ['tunings', 'Tunings'], ['tools', 'Tools: metronome, tuner, fretboard']].map(([k, l]) => `<a class="trow" href="#${k}"><span class="tn">${l}</span></a>`).join('')}<button type="button" class="trow" id="mLib"><span class="tn">Library and backup</span></button></div><p class="status small"></p>` });
      d.body.onclick = ev => { if (ev.target.closest('a')) d.close(); if (ev.target.closest('#mLib')) { d.close(); settingsDialog(); } };
      showStatus(LIB.status);
    }
  });
  refreshChrome();
}
async function boot() {
  shell();
  showStatus('loading');
  main().innerHTML = '<div class="page"><p class="muted">Opening your library…</p></div>';
  await G.initStore(showStatus);
  if (LIB.mode === 'local' && G.store.get('gl.settings', null) === null) LIB.settings.onboarded = false;
  showStatus(LIB.status || (LIB.mode === 'db' ? 'saved' : 'local'));
  refreshChrome();
  route();
}
boot();
}
