/* Guitar notebook: progressions */
{
const G = window.G;
const { $, $$, esc, uid, clamp, fmtDate, clone, noteName, sounding, chordName, shapeText, parseShape, tKey, tLetters, tLabel, snapTuning, diagram, LIB } = G;
const main = () => $('#main');

/* ---------- playback ---------- */
let player = null;
let recAudio = null, recLive = null;
function stopRecAudio() { if (recAudio) { recAudio.el.pause(); recAudio.done && recAudio.done(); recAudio = null; } }
function stopAll() { stopRecAudio(); if (recLive) { try { recLive.mr.stop(); } catch (e) {} } if (player) { player.sched.stop(); player.onStep && player.onStep(-1); player = null; } $$('.playing').forEach(e => e.classList.remove('playing')); }
function parsePattern(s) { return (s || '').toUpperCase().replace(/[^DUX.\-]/g, '').split(''); }
function playProg(p, onStep, once, opt) {
  stopAll();
  opt = opt || {};
  const items = p.items.filter(i => i.frets);
  if (!items.length || !G.actx()) return null;
  const bpm = clamp(p.bpm || 72, 30, 240), pat = parsePattern(p.strum);
  const slots = [];
  items.forEach((it, ci) => { const n = Math.max(1, Math.round((it.beats || 4) * 2)); for (let j = 0; j < n; j++) slots.push({ ci, j, n }); });
  const eighth = 30 / bpm;
  const sched = G.makeScheduler((step, when) => {
    if (once && step >= slots.length) { setTimeout(stopAll, 2200); player && player.sched.stop(); return eighth; }
    const s = slots[step % slots.length], it = items[s.ci];
    const midis = sounding(it.frets, p.tuning, p.capo);
    let act = null;
    if (pat.length) { const c = pat[(s.j) % pat.length]; act = c === 'D' ? 'down' : c === 'U' ? 'up' : c === 'X' ? 'mute' : null; }
    else if (s.j === 0) act = 'down';
    if (act === 'down' || act === 'up') {
      const left = pat.length ? 2 : (s.n - s.j);
      G.strum(midis, when, act, s.j === 0 ? 0.55 : 0.42, Math.max(0.35, left * eighth + (pat.length ? 0.15 : 0.6)), act === 'up' ? 0.014 : 0.02);
    }
    if (opt.click && s.j % 2 === 0) G.click(when, s.j === 0);
    if (s.j === 0 && onStep) { const d = Math.max(0, (when - G.actx().currentTime) * 1000); setTimeout(() => player && onStep(s.ci), d); }
    return eighth;
  });
  player = { sched, onStep };
  sched.start(() => eighth);
  return player;
}
async function playRec(r, btn, idle) {
  try {
    const url = await G.audioURL(r);
    const el = new Audio(url);
    recAudio = { id: r.id, el, done: () => { btn.textContent = idle; } };
    btn.textContent = 'Stop';
    el.onended = () => { if (recAudio && recAudio.el === el) { recAudio = null; btn.textContent = idle; } };
    await el.play();
  } catch (e) { console.error(e); btn.textContent = idle; recAudio = null; G.toast('This recording could not be played'); }
}
/* a recording that finished after you left the progression still gets saved to it */
async function addRecTo(p, blob) {
  try { const buf = await G.decodeBlob(blob); const a = await G.storeAudio(blob, 'recording', buf); p.recs = (p.recs || []).concat([{ id: a.id, mime: a.mime, wrapped: a.wrapped, size: a.size, dur: Math.round(buf.duration * 100) / 100, at: Date.now(), label: '' }]); G.save(p); G.toast('Recording saved to ' + G.title(p)); }
  catch (e) { console.error(e); G.toast('The recording could not be saved'); }
}
Object.assign(G, { playProg, stopAll });

/* ---------- list ---------- */
function viewProgs() {
  const draw = keep => {
    const l = G.filtered('prog'), total = G.all('prog').length;
    main().innerHTML = `<div class="page">
      <header class="ph"><div><h1>Progressions</h1><p class="muted">${total} saved${l.length !== total ? ', ' + l.length + ' shown' : ''}</p></div><a class="btn primary" href="#new-prog">New progression</a></header>
      ${G.progTabs ? G.progTabs('mine') : ''}
      ${total ? G.filterBar('prog') : ''}
      ${l.length ? `<ul class="plist">${l.map(p => `<li class="prow">
        <div class="pr-h"><a href="${G.href(p)}"><b>${esc(G.title(p))}</b></a>
          <span class="muted small">${G.tuningLine(p)}${p.bpm ? ' · ' + p.bpm + ' bpm' : ''}${p.key ? ' · ' + esc(p.key) : ''}${(p.tags || []).length ? ' · ' + p.tags.map(esc).join(', ') : ''}</span>
          <span class="row gap">${(p.recs || []).length ? `<button type="button" class="btn ghost sm" data-hear="${p.id}">Hear recording</button>` : ''}<button type="button" class="btn ghost sm" data-play="${p.id}">Play</button></span></div>
        <a class="pr-s" href="${G.href(p)}" aria-label="Open ${esc(G.title(p))}">${p.items.map(i => `<span class="pr-c">${diagram(Object.assign({}, i, { capo: p.capo }))}<span>${esc(G.chordTitle(i, p.tuning, p.capo))}</span></span>`).join('') || '<span class="muted small">No chords yet</span>'}</a>
      </li>`).join('')}</ul>` : total ? `<div class="empty"><p>No progressions match these filters.</p></div>` :
        `<div class="empty"><p class="lead">Build loops from shapes you draw or chords you have saved.</p><div class="row gap"><a class="btn primary" href="#new-prog">New progression</a><button type="button" class="btn ghost" id="impQC">Import your Quiet Citadel loops</button></div></div>`}
    </div>`;
    G.bindFilters('prog', k => { draw(k); if (k) { const q = $('#fq-prog'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });
    const imp = $('#impQC'); if (imp) imp.onclick = () => G.importDialog();
    main().onclick = e => {
      const h = e.target.closest('[data-hear]');
      if (h) { const p = G.get(h.dataset.hear); const r = (p.recs || [])[0]; if (!r) return; if (recAudio && recAudio.id === r.id) { stopRecAudio(); return; } stopAll(); playRec(r, h, 'Hear recording'); return; }
      const b = e.target.closest('[data-play]'); if (!b) return;
      if (player && player.id === b.dataset.play) { stopAll(); b.textContent = 'Play'; return; }
      $$('[data-play]').forEach(x => x.textContent = 'Play');
      const p = G.get(b.dataset.play); const row = b.closest('.prow');
      const pl = playProg(p, i => { $$('.pr-c', row).forEach((c, j) => c.classList.toggle('playing', j === i)); if (i < 0) b.textContent = 'Play'; });
      if (pl) { pl.id = p.id; b.textContent = 'Stop'; }
    };
  };
  draw();
}

/* ---------- editor ---------- */
function viewProg(id, isNew) {
  let p = isNew ? G.newProg() : G.get(id);
  if (!p) return G.notFound();
  let saved = !isNew, sel = null;
  const hist = [], fut = [];
  const snap = () => JSON.stringify(p);
  const mark = () => { hist.push(snap()); if (hist.length > 100) hist.shift(); fut.length = 0; };
  const persist = (quiet) => {
    if (!saved) { saved = true; history.replaceState(null, '', G.href(p)); }
    G.save(p, { quiet: true });
    const d = $('#pDates'); if (d) d.textContent = 'Created ' + fmtDate(p.created) + ', edited just now';
  };
  const restoreFrom = s => { const o = JSON.parse(s); Object.keys(p).forEach(k => delete p[k]); Object.assign(p, o); persist(); render(); };
  const undo = () => { if (!hist.length) return; fut.push(snap()); restoreFrom(hist.pop()); };
  const redo = () => { if (!fut.length) return; hist.push(snap()); restoreFrom(fut.pop()); };
  G.keyTarget = { undo, redo, space: () => $('#pPlay').click() };

  function render() {
    main().innerHTML = `<div class="page editor">
      <div class="crumb"><a href="#progressions">Progressions</a></div>
      <input class="tname" id="pName" type="text" value="${esc(p.name)}" placeholder="Name this progression" aria-label="Progression name">
      <div class="pmeta">
        <label class="fld inline">Tuning<select id="pTun">${G.tunings().map(t => `<option value="${esc(t.id)}"${tKey(t.notes) === tKey(p.tuning.notes) ? ' selected' : ''}>${esc(tLabel(t))}</option>`).join('')}${G.tunings().some(t => tKey(t.notes) === tKey(p.tuning.notes)) ? '' : `<option value="__own" selected>${esc(tLabel(p.tuning))}</option>`}</select></label>
        <label class="fld inline">${G.capoSelect(p.capo, 'pCapo')}</label>
        <label class="fld inline">Tempo<input id="pBpm" type="number" min="30" max="240" inputmode="numeric" value="${p.bpm || ''}" placeholder="72"></label>
        <label class="fld inline">Time<select id="pSig">${['4/4', '3/4', '6/8', '5/4', '7/8', '12/8'].map(s => `<option${s === p.timeSig ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
        <label class="fld inline">Key<input id="pKey" type="text" value="${esc(p.key)}" placeholder="Optional" size="8"></label>
      </div>
      <div class="strip" id="strip">${p.items.map((it, i) => card(it, i)).join('')}<button type="button" class="pcard add" id="pAdd"><span>Add chord</span></button></div>
      <div class="pbar">
        <button type="button" class="btn primary" id="pPlay">${player && player.id === p.id ? 'Stop' : 'Play loop'}</button>
        <label class="chk"><input type="checkbox" id="pClick"> Click track</label>
        <button type="button" class="btn ghost sm" id="pUndo">Undo</button><button type="button" class="btn ghost sm" id="pRedo">Redo</button>
        <span class="small muted">Drag chords to reorder. Tap the beat count to change it.</span>
      </div>
      <section class="precs" id="pRecs"></section>
      <div class="pgrid">
        <div>
          <div class="fld"><span>Mood and tags</span><div id="pTags"></div></div>
          <label class="fld">Strumming pattern<input id="pStrum" class="mono" type="text" value="${esc(p.strum)}" placeholder="D-DU-UDU (one letter per eighth note)" spellcheck="false"></label>
          <label class="fld">Notes<textarea id="pNotes" rows="4" placeholder="Feel, dynamics, where this could go in a song">${esc(p.notes)}</textarea></label>
        </div>
        <div>
          <label class="fld">Song<input id="pSong" type="text" value="${esc(p.song)}" placeholder="Which song this belongs to, if any"></label>
          <div class="row gap wrap meta"><span>Difficulty <select id="pDiff" aria-label="Difficulty"><option value="0">Not set</option>${['Easy', 'Some stretch', 'Takes practice', 'Hard', 'Very hard'].map((d, i) => `<option value="${i + 1}"${p.difficulty === i + 1 ? ' selected' : ''}>${d}</option>`).join('')}</select></span></div>
          <div class="row gap wrap meta"><span>Rating ${G.ratingHTML(p.rating)}</span><button type="button" class="lnk" id="pFav" aria-pressed="${!!p.fav}">${p.fav ? 'Favourite' : 'Mark as favourite'}</button></div>
          <div class="row gap wrap acts">
            <button type="button" class="btn ghost sm" id="pDup">Duplicate</button>
            <button type="button" class="btn ghost sm" id="pCol">Add to a collection</button>
            <button type="button" class="btn ghost sm" id="pCopy">Copy as text</button>
            <button type="button" class="btn ghost sm" id="pDl">Download .txt</button>
            <button type="button" class="btn ghost sm danger" id="pDel">${saved ? 'Delete' : 'Discard'}</button>
          </div>
          <p class="small muted" id="pDates">${saved ? 'Created ' + fmtDate(p.created) + ', edited ' + fmtDate(p.updated) : 'Not saved yet. It saves on your first change.'}</p>
          <div id="pRel"></div>
        </div>
      </div></div>`;
    bind();
  }
  function card(it, i) {
    return `<div class="pcard${sel === it.k ? ' sel' : ''}" data-k="${it.k}" tabindex="0" aria-label="Chord ${i + 1}: ${esc(G.chordTitle(it, p.tuning, p.capo))}">
      <span class="pc-i">${i + 1}</span>
      <div class="pc-d">${diagram(Object.assign({}, it, { capo: p.capo }))}</div>
      <span class="pc-n">${esc(G.chordTitle(it, p.tuning, p.capo))}</span>
      <span class="pc-s mono">${esc(shapeText(it.frets))}</span>
      <button type="button" class="pc-b" data-beats="${it.k}">${it.beats || 4} beat${(it.beats || 4) === 1 ? '' : 's'}</button>
      <span class="pc-a"><button type="button" class="lnk" data-edit="${it.k}">Edit</button><button type="button" class="lnk" data-cdup="${it.k}">Copy</button><button type="button" class="lnk" data-rm="${it.k}">Remove</button></span>
    </div>`;
  }
  function drawRecs() {
    const box = $('#pRecs'); if (!box) return;
    const recs = p.recs || [];
    box.innerHTML = `<div class="precs-h"><h2 class="sh">How it should sound</h2>
        <div class="row gap wrap"><button type="button" class="btn ${recs.length ? 'ghost' : 'primary'} sm" id="prRec">${recLive ? 'Stop and save' : 'Record it'}</button>
        <label class="btn ghost sm" for="prFile">Add a recording</label><input type="file" id="prFile" accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.aac,.ogg,.flac,.webm" hidden></div></div>
      ${recs.length ? `<ul class="prec-l">${recs.map((r, i) => `<li data-r="${i}"><button type="button" class="btn ghost sm" data-rp="${i}">Play</button>
          <input type="text" class="prec-n" value="${esc(r.label || '')}" placeholder="Take ${i + 1}" aria-label="Name of this recording">
          <span class="small muted mono">${G.fmtDur(r.dur)}</span><span class="small muted">${esc(fmtDate(r.at))}</span>
          <button type="button" class="lnk small danger" data-rd="${i}">Delete</button></li>`).join('')}</ul>`
        : `<p class="small muted">Play the progression the way it should go, strumming and all, so you can hear it again later. Recordings stay with this progression.</p>`}
      <div id="prMsg"></div>`;
    $('#prRec').onclick = toggleRec;
    $('#prFile').onchange = e => { const f = e.target.files[0]; if (f) addRec(f); };
    box.querySelectorAll('[data-rp]').forEach(b => b.onclick = () => { const r = recs[+b.dataset.rp]; if (recAudio && recAudio.id === r.id) { stopRecAudio(); return; } stopAll(); playRec(r, b, 'Play'); });
    box.querySelectorAll('.prec-n').forEach(inp => inp.oninput = () => { recs[+inp.closest('[data-r]').dataset.r].label = inp.value; persist(); });
    box.querySelectorAll('[data-rd]').forEach(b => b.onclick = () => {
      const i = +b.dataset.rd, r = recs[i];
      if (!confirm('Delete this recording? This cannot be undone.')) return;
      if (recAudio && recAudio.id === r.id) stopRecAudio();
      recs.splice(i, 1); p.recs = recs; persist(); drawRecs();
      if (G.assets) G.assets.delete(r.id).catch(er => console.warn(er));
    });
  }
  async function addRec(blob, name) {
    const msg = $('#prMsg'); if (msg) msg.innerHTML = '<p class="small">Saving the recording…</p>';
    try {
      const buf = await G.decodeBlob(blob);
      const a = await G.storeAudio(blob, name || blob.name || 'recording', buf);
      p.recs = (p.recs || []).concat([{ id: a.id, mime: a.mime, wrapped: a.wrapped, size: a.size, dur: Math.round(buf.duration * 100) / 100, at: Date.now(), label: '' }]);
      persist(); drawRecs();
    } catch (e) {
      console.error(e);
      if (msg) msg.innerHTML = `<p class="note">The recording could not be saved${e.code === 'no-assets' ? ': storage is not available here' : ''}. Try again.</p>`;
    }
  }
  async function toggleRec() {
    if (recLive) { recLive.mr.stop(); return; }
    stopAll();
    let stream;
    try { stream = await G.openMic(); }
    catch (e) { const m = $('#prMsg'); if (m) m.innerHTML = `<p class="note">${G.STANDALONE ? 'The microphone is blocked for this site. Allow it in your browser settings, then press Record it again.' : 'This page cannot reach the microphone here. Record with your phone, then use Add a recording.'}</p>`; return; }
    const mt = G.recMime(), mr = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 160000 } : undefined), chunks = [], t0 = performance.now();
    recLive = { mr };
    mr.ondataavailable = ev => { if (ev.data.size) chunks.push(ev.data); };
    mr.onstop = () => {
      stream.getTracks().forEach(x => x.stop());
      recLive = null;
      const type = mr.mimeType || mt || 'audio/webm', blob = new Blob(chunks, { type });
      if (blob.size < 2000) { drawRecs(); G.toast('The recording came out empty. Try again.'); return; }
      if ($('#pRecs')) addRec(blob, 'recording'); else addRecTo(p, blob);
    };
    mr.start(500);
    drawRecs();
    const b = $('#prRec'); if (b) b.classList.add('live');
    const tick = () => { const bb = $('#prRec'); if (!recLive || recLive.mr !== mr || !bb) return; bb.textContent = 'Stop and save · ' + G.fmtDur((performance.now() - t0) / 1000); requestAnimationFrame(tick); };
    tick();
  }

  function bind() {
    drawRecs();
    $('#pName').oninput = e => { p.name = e.target.value; persist(); };
    $('#pTun').onchange = e => { if (e.target.value === '__own') return; mark(); p.tuning = snapTuning(G.tuningById(e.target.value)); persist(); render(); G.toast('Tuning changed for this progression. Shapes stay, so the notes changed.'); };
    $('#pCapo').onchange = e => { mark(); p.capo = +e.target.value; persist(); render(); };
    $('#pBpm').onchange = e => { mark(); const v = parseInt(e.target.value, 10); p.bpm = v ? clamp(v, 30, 240) : null; persist(); };
    $('#pSig').onchange = e => { p.timeSig = e.target.value; persist(); };
    $('#pKey').oninput = e => { p.key = e.target.value; persist(); };
    $('#pStrum').oninput = e => { p.strum = e.target.value; persist(); };
    $('#pNotes').oninput = e => { p.notes = e.target.value; persist(); };
    $('#pSong').oninput = e => { p.song = e.target.value; persist(); };
    $('#pDiff').onchange = e => { p.difficulty = +e.target.value; persist(); };
    $('#pTags').appendChild(G.tagField(p, persist));
    const rate = e => { const b = e.target.closest('[data-rate]'); if (!b) return; p.rating = p.rating === +b.dataset.rate ? 0 : +b.dataset.rate; $('.rating').outerHTML = G.ratingHTML(p.rating); $('.rating').onclick = rate; persist(); };
    $('.rating').onclick = rate;
    $('#pFav').onclick = e => { p.fav = !p.fav; e.target.textContent = p.fav ? 'Favourite' : 'Mark as favourite'; persist(); };
    $('#pUndo').onclick = undo; $('#pRedo').onclick = redo;
    $('#pPlay').onclick = () => {
      if (player && player.id === p.id) { stopAll(); $('#pPlay').textContent = 'Play loop'; return; }
      const pl = playProg(p, i => { $$('.pcard[data-k]').forEach((c, j) => c.classList.toggle('playing', j === i)); if (i < 0) { const b = $('#pPlay'); if (b) b.textContent = 'Play loop'; } }, false, { click: $('#pClick').checked });
      if (pl) { pl.id = p.id; $('#pPlay').textContent = 'Stop'; }
    };
    $('#pAdd').onclick = addDialog;
    $('#pDup').onclick = () => { const n = clone(p); n.id = uid('p'); n.name = G.title(p) + ' (copy)'; n.created = n.updated = Date.now(); G.save(n, { now: true }); location.hash = G.href(n); G.toast('Duplicated'); };
    $('#pCol').onclick = () => { persist(); G.addToCollection(p); };
    $('#pCopy').onclick = () => G.copyText(progText(p));
    $('#pDl').onclick = () => G.download(fileName(G.title(p)) + '.txt', progText(p));
    $('#pDel').onclick = () => {
      stopAll();
      if (!saved) { location.hash = 'progressions'; return; }
      G.trash(p); location.hash = 'progressions';
      G.toast('Moved "' + G.title(p) + '" to recently deleted', { label: 'Undo', fn: () => { G.restore(p); location.hash = G.href(p); } });
    };
    $('#strip').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) { const c = e.target.closest('.pcard[data-k]'); if (c && !dragMoved) { const it = p.items.find(x => x.k === c.dataset.k); G.strum(sounding(it.frets, p.tuning, p.capo)); sel = c.dataset.k; $$('.pcard').forEach(x => x.classList.toggle('sel', x === c)); } return; }
      const k = b.dataset.beats || b.dataset.edit || b.dataset.cdup || b.dataset.rm; if (!k) return;
      const idx = p.items.findIndex(x => x.k === k), it = p.items[idx];
      if (b.dataset.beats) { mark(); const seq = [1, 2, 3, 4, 6, 8]; it.beats = seq[(seq.indexOf(it.beats || 4) + 1) % seq.length]; persist(); b.textContent = it.beats + ' beat' + (it.beats === 1 ? '' : 's'); }
      if (b.dataset.edit) editItem(it);
      if (b.dataset.cdup) { mark(); const n = clone(it); n.k = uid('k'); p.items.splice(idx + 1, 0, n); persist(); render(); }
      if (b.dataset.rm) { mark(); p.items.splice(idx, 1); persist(); render(); G.toast('Removed chord', { label: 'Undo', fn: undo }); }
    });
    $('#strip').addEventListener('keydown', e => {
      const c = e.target.closest('.pcard[data-k]'); if (!c) return;
      const idx = p.items.findIndex(x => x.k === c.dataset.k);
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault(); const to = clamp(idx + (e.key === 'ArrowLeft' ? -1 : 1), 0, p.items.length - 1); if (to === idx) return;
        mark(); const [m] = p.items.splice(idx, 1); p.items.splice(to, 0, m); persist(); render(); $(`.pcard[data-k="${m.k}"]`).focus();
      } else if (e.key === 'Enter') editItem(p.items[idx]);
      else if (e.key === 'Delete' || e.key === 'Backspace') { mark(); p.items.splice(idx, 1); persist(); render(); }
    });
    dragInit();
    related();
  }
  function related() {
    const shapes = new Set(p.items.map(i => shapeText(i.frets)));
    const k = tKey(p.tuning.notes);
    const rel = G.all('prog').filter(o => o.id !== p.id && tKey(o.tuning.notes) === k).map(o => ({ o, n: o.items.filter(i => shapes.has(shapeText(i.frets))).length })).filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 5);
    $('#pRel').innerHTML = rel.length ? `<h3 class="sh">Shares chords with</h3><ul class="plain">${rel.map(x => `<li><a href="${G.href(x.o)}">${esc(G.title(x.o))}</a> <span class="muted small">${x.n} in common</span></li>`).join('')}</ul>` : '';
  }
  /* pointer drag to reorder, long-press on touch */
  let dragMoved = false;
  function dragInit() {
    const strip = $('#strip');
    let drag = null;
    strip.onpointerdown = e => {
      const c = e.target.closest('.pcard[data-k]');
      if (!c || e.target.closest('button') || e.button > 0) return;
      dragMoved = false;
      drag = { c, x: e.clientX, y: e.clientY, id: e.pointerId, on: false, touch: e.pointerType !== 'mouse', t: setTimeout(() => { if (drag && !drag.on && drag.touch) start(); }, 280) };
    };
    const start = () => {
      drag.on = true; dragMoved = true; mark();
      const r = drag.c.getBoundingClientRect();
      drag.ghost = drag.c.cloneNode(true); drag.ghost.className = 'pcard ghost';
      drag.ghost.style.width = r.width + 'px'; drag.ox = drag.x - r.left; drag.oy = drag.y - r.top;
      document.body.appendChild(drag.ghost); drag.c.classList.add('lifted');
      try { strip.setPointerCapture(drag.id); } catch (er) {}
      move(drag.x, drag.y);
    };
    const move = (x, y) => {
      drag.ghost.style.transform = `translate(${x - drag.ox}px,${y - drag.oy}px)`;
      const over = $$('.pcard[data-k]', strip).find(o => { if (o === drag.c) return false; const r = o.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; });
      if (over) { const r = over.getBoundingClientRect(); strip.insertBefore(drag.c, x < r.left + r.width / 2 ? over : over.nextSibling); }
    };
    strip.onpointermove = e => {
      if (!drag) return;
      if (!drag.on) {
        if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) { if (drag.touch) { clearTimeout(drag.t); drag = null; return; } drag.x = e.clientX; drag.y = e.clientY; start(); }
        return;
      }
      e.preventDefault(); move(e.clientX, e.clientY);
    };
    const end = () => {
      if (!drag) return; clearTimeout(drag.t);
      if (drag.on) {
        drag.ghost.remove(); drag.c.classList.remove('lifted');
        const order = $$('.pcard[data-k]', strip).map(c => c.dataset.k);
        const changed = order.join() !== p.items.map(i => i.k).join();
        if (changed) { p.items.sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k)); persist(); render(); } else hist.pop();
        setTimeout(() => { dragMoved = false; }, 50);
      }
      drag = null;
    };
    strip.onpointerup = end; strip.onpointercancel = end;
    strip.addEventListener('touchmove', e => { if (drag && drag.on) e.preventDefault(); }, { passive: false });
  }
  function editItem(it, isNew) {
    mark();
    const ch = { frets: it.frets.slice(), fingers: (it.fingers || []).slice(), fingersAuto: it.fingersAuto !== false, barres: clone(it.barres || []), pos: it.pos || 0, capo: p.capo, name: it.name };
    const body = document.createElement('div');
    body.className = 'ced in-dlg';
    body.innerHTML = `<div class="ced-l"><div id="dEdit"></div></div><div class="ced-r">
      <label class="fld">Name<input id="dName" type="text" value="${esc(it.name || '')}" placeholder="Leave empty to use the detected name"></label>
      <label class="fld">Shape, string 6 to 1<input id="dShape" class="mono" type="text" value="${esc(shapeText(ch.frets))}"></label>
      <div class="row gap wrap"><button type="button" class="btn ghost sm" id="dPlay">Strum</button><button type="button" class="btn ghost sm" id="dUndo">Undo</button><button type="button" class="btn ghost sm" id="dClear">Clear</button></div>
      ${it.ref && G.get(it.ref) ? `<p class="small muted">From your chord "${esc(G.title(G.get(it.ref)))}". Changes here stay in this progression.</p>` : `<label class="chk"><input type="checkbox" id="dKeep"> Also save to my chords</label>`}
    </div>`;
    const d = G.dialog({
      title: isNew ? 'New chord' : 'Edit chord', wide: true, body,
      actions: [{ label: 'Cancel', fn: () => { hist.pop(); if (isNew) { p.items = p.items.filter(x => x !== it); render(); } } }, {
        label: 'Done', kind: 'primary', fn: () => {
          Object.assign(it, { frets: ch.frets, fingers: ch.fingers, fingersAuto: ch.fingersAuto, barres: ch.barres, pos: ch.pos, name: $('#dName').value.trim() });
          const keep = $('#dKeep');
          if (keep && keep.checked) { const c = G.newChord({ name: it.name, frets: it.frets.slice(), fingers: it.fingers.slice(), fingersAuto: it.fingersAuto, barres: clone(it.barres), pos: it.pos, tuning: clone(p.tuning), capo: p.capo }); G.save(c, { now: true }); it.ref = c.id; G.toast('Saved to your chords too'); }
          persist(); render();
        }
      }]
    });
    const ed = G.chordEditor($('#dEdit', body), ch, () => p.tuning, () => { $('#dShape', body).value = shapeText(ch.frets); });
    const prevKey = G.keyTarget; G.keyTarget = { undo: () => ed.undo(), redo: () => ed.redo() };
    const oldClose = d.close; d.close = () => { G.keyTarget = prevKey; oldClose(); };
    $('#dShape', body).onchange = e => { const f = parseShape(e.target.value); if (f) ed.setShape(f); };
    $('#dPlay', body).onclick = () => G.strum(sounding(ch.frets, p.tuning, p.capo));
    $('#dUndo', body).onclick = () => ed.undo();
    $('#dClear', body).onclick = () => ed.clear();
  }
  function addDialog() {
    const k = tKey(p.tuning.notes);
    let q = '';
    const body = document.createElement('div');
    const d = G.dialog({ title: 'Add chord', wide: true, body, actions: [{ label: 'Done', kind: 'primary' }] });
    const draw = () => {
      const lib = G.all('chord').filter(c => tKey(c.tuning.notes) === k && G.matches(c, q)).sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0) || (b.rating || 0) - (a.rating || 0) || b.updated - a.updated);
      const other = G.all('chord').filter(c => tKey(c.tuning.notes) !== k).length;
      const inLoop = []; const seen = new Set(); p.items.forEach(i => { const s = shapeText(i.frets); if (!seen.has(s)) { seen.add(s); inLoop.push(i); } });
      body.innerHTML = `<div class="row gap wrap"><button type="button" class="btn primary" id="aNew">Draw a new chord</button>
        <input type="search" id="aQ" placeholder="Search your chords" value="${esc(q)}" aria-label="Search your chords"></div>
        ${inLoop.length ? `<h3 class="sh sm">Already in this loop</h3><div class="minis">${inLoop.map((i, n) => `<button type="button" class="mini" data-rep="${n}">${diagram(Object.assign({}, i, { capo: p.capo }))}<span>${esc(G.chordTitle(i, p.tuning, p.capo))}</span></button>`).join('')}</div>` : ''}
        <h3 class="sh sm">Your chords in ${esc(tLetters(p.tuning.notes))}</h3>
        ${lib.length ? `<div class="minis">${lib.map(c => `<button type="button" class="mini" data-lib="${c.id}" title="${esc(c.notes || '')}">${diagram(c)}<span>${esc(G.title(c))}</span>${c.capo !== p.capo ? `<span class="small muted">capo ${c.capo}</span>` : ''}</button>`).join('')}</div>` : `<p class="muted small">${q ? 'No matches.' : 'No saved chords in this tuning yet.'}</p>`}
        ${other ? `<p class="small muted">${other} saved chord${other > 1 ? 's are' : ' is'} in other tunings and hidden here, because the same shape gives different notes.</p>` : ''}`;
      $('#aQ', body).oninput = e => { q = e.target.value; const pos = e.target.selectionStart; draw(); const n = $('#aQ', body); n.focus(); n.setSelectionRange(pos, pos); };
    };
    body.addEventListener('click', e => {
      if (e.target.id === 'aNew') { d.close(); const it = { k: uid('k'), name: '', frets: [0, 0, 0, 0, 0, 0], fingers: [], fingersAuto: true, barres: [], pos: 1, beats: 4, ref: null }; p.items.push(it); render(); editItem(it, true); return; }
      const b = e.target.closest('[data-lib],[data-rep]'); if (!b) return;
      mark();
      let it;
      if (b.dataset.lib) { const c = G.get(b.dataset.lib); it = G.progItem(c); G.strum(sounding(c.frets, c.tuning, c.capo)); }
      else { const seen = []; const s2 = new Set(); p.items.forEach(i => { const s = shapeText(i.frets); if (!s2.has(s)) { s2.add(s); seen.push(i); } }); it = clone(seen[+b.dataset.rep]); it.k = uid('k'); }
      p.items.push(it); persist(); render();
      G.toast('Added ' + G.chordTitle(it, p.tuning, p.capo) + ' as chord ' + p.items.length);
    });
    draw();
  }
  render();
}
function progText(p) {
  const lines = [G.title(p), 'Tuning: ' + tLabel(p.tuning) + ' (' + p.tuning.notes.map(noteName).join(' ') + ')' + (p.capo ? ', capo ' + p.capo + '. Frets are counted from the capo.' : '.'), 'Shapes are written string 6 to string 1.'];
  const meta = [p.bpm ? p.bpm + ' bpm' : '', p.timeSig, p.key ? 'key ' + p.key : ''].filter(Boolean).join(', ');
  if (meta) lines.push(meta);
  lines.push('');
  p.items.forEach((it, i) => {
    const snd = sounding(it.frets, p.tuning, p.capo).filter(m => m != null).map(noteName).join(' ');
    lines.push(`${i + 1}. ${G.chordTitle(it, p.tuning, p.capo).padEnd(16)} ${shapeText(it.frets).padEnd(12)} ${snd}  (${it.beats || 4} beats)`);
  });
  if (p.strum) lines.push('', 'Strum: ' + p.strum);
  if ((p.tags || []).length) lines.push('Tags: ' + p.tags.join(', '));
  if (p.song) lines.push('Song: ' + p.song);
  if (p.notes) lines.push('', p.notes);
  return lines.join('\n') + '\n';
}
const fileName = s => (s || 'untitled').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').toLowerCase().slice(0, 60) || 'untitled';
Object.assign(G, { viewProgs, viewProg, progText, fileName });
}
