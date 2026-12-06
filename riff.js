/* Guitar notebook: riffs, recording, transcription, tab editor */
{
const G = window.G;
const { $, $$, esc, uid, clamp, fmtDate, fmtDur, clone, noteName, pcName, tKey, tLetters, tLabel, snapTuning, LIB } = G;
const main = () => $('#main');

/* ---------- audio storage ---------- */
const urlCache = new Map(), bufCache = new Map();
function blobToB64(blob) { return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); }); }
function kindOf(blob, name) {
  const t = (blob.type || '').split(';')[0].toLowerCase(), n = (name || '').toLowerCase();
  if (/webm/.test(t) || n.endsWith('.webm')) return 'webm';
  if (/mp4|m4a|x-m4a|quicktime/.test(t) || /\.(m4a|mp4|mov)$/.test(n)) return 'mp4';
  return 'other';
}
function wavFrom(buf) {
  const sr = 22050, len = Math.ceil(buf.duration * sr);
  const off = new OfflineAudioContext(1, len, sr), src = off.createBufferSource();
  src.buffer = buf; src.connect(off.destination); src.start();
  return off.startRendering().then(r => {
    const d = r.getChannelData(0), out = new DataView(new ArrayBuffer(44 + d.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); out.setUint32(4, 36 + d.length * 2, true); w(8, 'WAVE'); w(12, 'fmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true);
    out.setUint32(24, sr, true); out.setUint32(28, sr * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, d.length * 2, true);
    for (let i = 0; i < d.length; i++) out.setInt16(44 + i * 2, clamp(d[i], -1, 1) * 32767, true);
    return new Blob([out.buffer], { type: 'audio/wav' });
  });
}
async function storeAudio(blob, name, decoded) {
  const assets = G.assets;
  if (!assets) throw Object.assign(new Error('no-assets'), { code: 'no-assets' });
  const k = kindOf(blob, name);
  if (G.STANDALONE) { const r = await assets.upload(blob, { type: blob.type || 'audio/webm' }); return { id: r.id, mime: (blob.type || '').split(';')[0] || 'audio/webm', wrapped: false, size: r.sizeBytes }; }
  if (k !== 'other' && blob.size <= 19.5e6) {
    const r = await assets.upload(blob, { type: k === 'webm' ? 'video/webm' : 'video/mp4' });
    return { id: r.id, mime: (blob.type || '').split(';')[0] || (k === 'webm' ? 'audio/webm' : 'audio/mp4'), wrapped: false, size: r.sizeBytes };
  }
  let b = blob, mime = (blob.type || '').split(';')[0] || 'audio/wav';
  if (b.size > 14e6) { b = await wavFrom(decoded || await decodeBlob(blob)); mime = 'audio/wav'; }
  if (b.size > 14e6) throw Object.assign(new Error('too-long'), { code: 'too-long' });
  const json = JSON.stringify({ v: 1, mime, b64: await blobToB64(b) });
  const r = await assets.upload(new Blob([json], { type: 'application/json' }), { type: 'application/json' });
  return { id: r.id, mime, wrapped: true, size: r.sizeBytes };
}
async function audioURL(a) {
  if (!a) return null;
  if (urlCache.has(a.id)) return urlCache.get(a.id);
  let url = G.STANDALONE ? null : '/_blob/' + a.id;
  if (G.STANDALONE && !a.wrapped) url = URL.createObjectURL(await G.assetBlob(a.id));
  if (a.wrapped) {
    const j = JSON.parse(await (await G.assetBlob(a.id)).text());
    const bin = atob(j.b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    url = URL.createObjectURL(new Blob([u], { type: j.mime }));
  }
  urlCache.set(a.id, url);
  return url;
}
async function decodeBlob(blob) { const ab = await blob.arrayBuffer(); return await new Promise((res, rej) => G.actx().decodeAudioData(ab, res, rej)); }
async function decodedFor(riff) {
  if (!riff.audio) return null;
  if (bufCache.has(riff.audio.id)) return bufCache.get(riff.audio.id);
  const url = await audioURL(riff.audio);
  const b = await decodeBlob(await (await fetch(url)).blob());
  bufCache.set(riff.audio.id, b);
  return b;
}
function peaksOf(buf, n) {
  const d = buf.getChannelData(0), step = Math.max(1, Math.floor(d.length / n)), out = [];
  let mx = 0;
  for (let i = 0; i < n; i++) { let m = 0; for (let j = i * step; j < Math.min(d.length, (i + 1) * step); j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; } out.push(m); if (m > mx) mx = m; }
  return out.map(v => Math.round((mx ? v / mx : 0) * 100) / 100);
}
function peaksSVG(r, big) {
  const p = r.peaks || [];
  if (!p.length) return r.tab && r.tab.notes.length ? `<span class="tabmini mono">${esc(miniTab(r))}</span>` : '<span class="muted small">No audio</span>';
  const W = 200, H = big ? 56 : 30;
  return `<svg class="wave" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${p.map((v, i) => { const h = Math.max(1, v * (H - 2)); const x = i * W / p.length; return `<rect x="${x.toFixed(1)}" y="${((H - h) / 2).toFixed(1)}" width="${(W / p.length * 0.6).toFixed(2)}" height="${h.toFixed(1)}"/>`; }).join('')}</svg>`;
}
function miniTab(r) { return r.tab.notes.slice().sort((a, b) => a.t - b.t).slice(0, 10).map(n => (6 - n.s) + ':' + n.f).join(' '); }
G.peaksSVG = peaksSVG;

/* ---------- list ---------- */
function viewRiffs() {
  const draw = keep => {
    const l = G.filtered('riff'), total = G.all('riff').length;
    main().innerHTML = `<div class="page">
      <header class="ph"><div><h1>Riffs</h1><p class="muted">${total} saved${l.length !== total ? ', ' + l.length + ' shown' : ''}</p></div>
      <div class="row gap wrap"><a class="btn ghost" href="#calibrate">Calibrate transcription</a><a class="btn ghost" href="#new-tab">Write a tab</a><a class="btn primary" href="#new-riff">Record or import</a></div></header>
      ${total ? G.filterBar('riff') : ''}
      ${l.length ? `<ul class="rlist">${l.map(r => `<li><a class="rrow" href="${G.href(r)}">
          <span class="rw">${peaksSVG(r)}</span>
          <span class="rt"><b>${esc(G.title(r))}</b><span class="muted small">${r.audio && r.audio.dur ? fmtDur(r.audio.dur) + ' · ' : ''}${G.tuningLine(r)} · ${fmtDate(r.created)}${r.tab && r.tab.notes.length ? ' · tab, ' + r.tab.notes.length + ' notes' : ''}</span>
          ${(r.tags || []).length ? `<span class="small">${r.tags.map(esc).join(', ')}</span>` : ''}</span></a></li>`).join('')}</ul>`
        : total ? '<div class="empty"><p>No riffs match these filters.</p></div>' :
          `<div class="empty"><p class="lead">Record a riff or import a voice memo, then turn it into tab.</p><p class="muted">The transcription is a first draft you can correct note by note.</p><div class="row gap"><a class="btn primary" href="#new-riff">Record or import</a><a class="btn ghost" href="#new-tab">Write a tab by hand</a></div></div>`}
    </div>`;
    G.bindFilters('riff', k => { draw(k); if (k) { const q = $('#fq-riff'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });
  };
  draw();
}

/* ---------- riff editor ---------- */
let rec = null, audioEl = null, raf = null, synthNodes = [];
function stopRiffAudio() {
  if (audioEl) { audioEl.pause(); }
  synthNodes.forEach(n => { try { n.src.stop(); } catch (e) {} }); synthNodes = [];
  cancelAnimationFrame(raf);
}
G.stopRiffAudio = stopRiffAudio;
function viewRiff(id, mode) {
  let r = mode ? G.newRiff() : G.get(id);
  if (!r) return G.notFound();
  let saved = !mode;
  const T = { pps: LIB.settings.pps || 140, sel: new Set(), tool: (r.tab.notes.length || mode === 'riff') ? 'select' : 'add', listen: 'rec', rate: 1, keepPitch: true, snap: true, digits: '', digitT: null, playing: false, pos: 0, lastFret: 0 };
  const hist = [], fut = [];
  const snapTab = () => JSON.stringify(r.tab);
  const mark = () => { hist.push(snapTab()); if (hist.length > 150) hist.shift(); fut.length = 0; };
  const undo = () => { if (!hist.length) return; fut.push(snapTab()); r.tab = JSON.parse(hist.pop()); T.sel.clear(); persist(); drawTab(); };
  const redo = () => { if (!fut.length) return; hist.push(snapTab()); r.tab = JSON.parse(fut.pop()); T.sel.clear(); persist(); drawTab(); };
  const persist = () => {
    if (!saved) { saved = true; history.replaceState(null, '', G.href(r)); }
    G.save(r, { quiet: true });
    const d = $('#rDates'); if (d) d.textContent = 'Created ' + fmtDate(r.created) + ', edited just now';
  };
  const openM = () => r.tuning.notes.map(m => m + (r.capo || 0));
  const pitch = n => openM()[n.s] + n.f;

  main().innerHTML = `<div class="page editor riff">
    <div class="crumb"><a href="#riffs">Riffs</a></div>
    <input class="tname" id="rName" type="text" value="${esc(r.name)}" placeholder="Name this riff" aria-label="Riff name">
    <div class="pmeta">
      <label class="fld inline">Tuning<select id="rTun">${G.tunings().map(t => `<option value="${esc(t.id)}"${tKey(t.notes) === tKey(r.tuning.notes) ? ' selected' : ''}>${esc(tLabel(t))}</option>`).join('')}${G.tunings().some(t => tKey(t.notes) === tKey(r.tuning.notes)) ? '' : `<option value="__own" selected>${esc(tLabel(r.tuning))}</option>`}</select></label>
      <label class="fld inline">${G.capoSelect(r.capo, 'rCapo')}</label>
      <label class="fld inline">Tempo<input id="rBpm" type="number" min="30" max="240" inputmode="numeric" value="${r.bpm || ''}" placeholder="None"></label>
    </div>
    <section class="audio" id="audio"></section>
    <section class="tabsec">
      <div class="tabtools" role="toolbar" aria-label="Tab tools">
        <div class="seg" role="radiogroup" aria-label="Tap mode"><button type="button" role="radio" data-tool="select">Select</button><button type="button" role="radio" data-tool="add">Add notes</button></div>
        <span class="tgroup"><button type="button" class="btn ghost sm" data-tech="h" title="Hammer-on into this note (H)">Hammer-on</button><button type="button" class="btn ghost sm" data-tech="p" title="Pull-off into this note (P)">Pull-off</button><button type="button" class="btn ghost sm" data-tech="s" title="Slide into this note (S)">Slide</button><button type="button" class="btn ghost sm" data-tech="b" title="Bend (B)">Bend</button><button type="button" class="btn ghost sm" data-tech="v" title="Vibrato (V)">Vibrato</button><button type="button" class="btn ghost sm" data-tech="x" title="Clear technique">Plain</button></span>
        <span class="tgroup"><button type="button" class="btn ghost sm" id="tDel">Delete</button><button type="button" class="btn ghost sm" id="tQuant" title="Snap selected notes to the tempo grid">Snap to beat</button><button type="button" class="btn ghost sm" id="tUndo">Undo</button><button type="button" class="btn ghost sm" id="tRedo">Redo</button></span>
        <span class="tgroup"><button type="button" class="ib" id="zOut" aria-label="Zoom out">&minus;</button><span class="small muted">Zoom</span><button type="button" class="ib" id="zIn" aria-label="Zoom in">+</button></span>
      </div>
      <div class="tabbox"><div class="slabels" id="slabels" aria-hidden="true"></div><div class="tabwrap" id="tabwrap" tabindex="0" aria-label="Tab editor. Select a note, type a fret number, use arrow keys to move it."><div class="tabin" id="tabin"></div></div></div>
      <div class="selpanel" id="selpanel"></div>
      <p class="small muted" id="tabinfo"></p>
      <div class="row gap wrap acts"><button type="button" class="btn ghost sm" id="tCopy">Copy tab as text</button><button type="button" class="btn ghost sm" id="tTxt">Download .txt</button><button type="button" class="btn ghost sm" id="tXml">Download MusicXML (Guitar Pro, MuseScore)</button></div>
    </section>
    <div class="pgrid">
      <div><div class="fld"><span>Mood and tags</span><div id="rTags"></div></div>
        <label class="fld">Notes<textarea id="rNotes" rows="3" placeholder="What it is, where it might go">${esc(r.notes)}</textarea></label></div>
      <div><div class="row gap wrap meta"><span>Rating ${G.ratingHTML(r.rating)}</span><button type="button" class="lnk" id="rFav">${r.fav ? 'Favourite' : 'Mark as favourite'}</button></div>
        <div class="row gap wrap acts"><button type="button" class="btn ghost sm" id="rCol">Add to a collection</button><button type="button" class="btn ghost sm" id="rDup">Duplicate</button><button type="button" class="btn ghost sm danger" id="rDel">${saved ? 'Delete' : 'Discard'}</button></div>
        <p class="small muted" id="rDates">${saved ? 'Created ' + fmtDate(r.created) + ', edited ' + fmtDate(r.updated) : 'Not saved yet. It saves on your first change.'}</p></div>
    </div></div>`;

  /* meta */
  $('#rName').oninput = e => { r.name = e.target.value; persist(); };
  $('#rTun').onchange = e => { if (e.target.value === '__own') return; mark(); r.tuning = snapTuning(G.tuningById(e.target.value)); persist(); drawTab(); G.toast('Tuning changed for this riff. Frets stay, so the notes changed.'); };
  $('#rCapo').onchange = e => { r.capo = +e.target.value; persist(); drawTab(); };
  $('#rBpm').onchange = e => { const v = parseInt(e.target.value, 10); r.bpm = v ? clamp(v, 30, 240) : null; persist(); drawTab(); };
  $('#rTags').appendChild(G.tagField(r, persist));
  $('#rNotes').oninput = e => { r.notes = e.target.value; persist(); };
  const rate = e => { const b = e.target.closest('[data-rate]'); if (!b) return; r.rating = r.rating === +b.dataset.rate ? 0 : +b.dataset.rate; $('.rating').outerHTML = G.ratingHTML(r.rating); $('.rating').onclick = rate; persist(); };
  $('.rating').onclick = rate;
  $('#rFav').onclick = e => { r.fav = !r.fav; e.target.textContent = r.fav ? 'Favourite' : 'Mark as favourite'; persist(); };
  $('#rCol').onclick = () => { persist(); G.addToCollection(r); };
  $('#rDup').onclick = () => { const n = clone(r); n.id = uid('r'); n.name = G.title(r) + ' (copy)'; n.created = n.updated = Date.now(); G.save(n, { now: true }); location.hash = G.href(n); };
  $('#rDel').onclick = () => {
    stopRiffAudio(); if (!saved) { location.hash = 'riffs'; return; }
    G.trash(r); location.hash = 'riffs';
    G.toast('Moved "' + G.title(r) + '" to recently deleted', { label: 'Undo', fn: () => { G.restore(r); location.hash = G.href(r); } });
  };

  /* ---------- audio panel ---------- */
  function drawAudio(msg) {
    const box = $('#audio');
    if (rec) return;
    if (!r.audio) {
      box.innerHTML = `<div class="rec-empty">
        ${G.isPhone() && !G.STANDALONE ? `<div class="rec-or"><label class="btn primary" for="capA">Record sound</label><input type="file" id="capA" accept="audio/*" capture hidden>
          <label class="btn ghost" for="capV">Film it</label><input type="file" id="capV" accept="video/*" capture="environment" hidden>
          <p class="small muted">Opens your phone's recorder or camera and brings the take straight back here. Filming works on every phone; only the sound is kept.</p></div>`
          : '<button type="button" class="recbtn" id="recGo"><span class="rdot"></span><span>Record</span></button>'}
        <div class="rec-or"><label class="btn ghost" for="impFile">Import a recording</label><input type="file" id="impFile" accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.aac,.ogg,.flac,.webm" hidden>
        <p class="small muted">Voice memos (.m4a), .mp3, .wav, .webm and others. Or skip audio and write the tab below.</p></div>
        ${msg ? `<div class="note">${msg}</div>` : ''}</div>`;
      if ($('#recGo')) $('#recGo').onclick = startRec;
      ['#capA', '#capV'].forEach(q => { const el = $(q); if (el) el.onchange = e => { const f = e.target.files[0]; if (f) takeFile(f); }; });
      $('#impFile').onchange = e => { const f = e.target.files[0]; if (f) takeFile(f); };
      return;
    }
    box.innerHTML = `<div class="player">
      <button type="button" class="btn primary" id="aPlay">Play</button>
      <span class="mono small" id="aTime">0:00 / ${fmtDur(r.audio.dur)}</span>
      <div class="seg sm" role="radiogroup" aria-label="Listen to">${[['rec', 'Recording'], ['tab', 'Tab'], ['both', 'Both']].map(([k, l]) => `<button type="button" role="radio" aria-checked="${T.listen === k}" data-listen="${k}">${l}</button>`).join('')}</div>
      <label class="fld inline">Speed<select id="aRate">${[0.5, 0.75, 1].map(v => `<option value="${v}"${v === T.rate ? ' selected' : ''}>${v * 100}%</option>`).join('')}</select></label>
      <button type="button" class="btn ghost" id="aTx">${r.tab.notes.length ? 'Transcribe again' : 'Transcribe to tab'}</button>
      <details class="more"><summary class="lnk">More</summary><div class="row gap wrap"><label class="btn ghost sm" for="repFile">Replace recording</label><input type="file" id="repFile" accept="audio/*,video/mp4,video/webm" hidden><button type="button" class="btn ghost sm danger" id="aRm">Remove recording</button></div></details>
    </div>${msg ? `<div class="note">${msg}</div>` : ''}<div id="txPanel"></div>`;
    $('#aPlay').onclick = togglePlay;
    $$('[data-listen]').forEach(b => b.onclick = () => { T.listen = b.dataset.listen; if (T.playing) { togglePlay(); togglePlay(); } drawAudio(); });
    $('#aRate').onchange = e => { T.rate = +e.target.value; if (T.playing) { togglePlay(); togglePlay(); } };
    $('#aTx').onclick = transcribeDialog;
    $('#repFile').onchange = e => { const f = e.target.files[0]; if (f) takeFile(f, true); };
    $('#aRm').onclick = () => G.confirmBox('Remove this recording? The tab stays.', 'Remove recording', async () => {
      stopRiffAudio(); const a = r.audio; r.audio = null; r.peaks = []; persist(); drawAudio(); drawTab();
      if (G.assets) try { await G.assets.delete(a.id); } catch (e) { console.warn(e); }
    });
  }
  async function takeFile(f, replace) {
    if (f.size > 60e6) { drawAudio('That file is over 60 MB. Trim it to the riff first.'); return; }
    $('#audio').innerHTML = '<p class="muted">Reading the file…</p>';
    try {
      const buf = await decodeBlob(f);
      await keepAudio(f, buf, f.name, replace);
      if (!r.name) { r.name = f.name.replace(/\.[^.]+$/, ''); $('#rName').value = r.name; persist(); }
    } catch (e) { console.error(e); drawAudio('This browser could not read that file. Try .m4a, .mp3 or .wav.'); }
  }
  async function keepAudio(blob, buf, name, replace) {
    $('#audio').innerHTML = '<p class="muted">Saving the recording…</p>';
    try {
      const old = r.audio;
      const a = await storeAudio(blob, name, buf);
      a.dur = Math.round(buf.duration * 100) / 100;
      bufCache.set(a.id, buf);
      r.audio = a; r.peaks = peaksOf(buf, 120);
      persist(); G.flushNow && G.flushNow();
      drawAudio(); drawTab();
      G.toast('Recording saved');
      if (replace && old && G.assets) G.assets.delete(old.id).catch(e => console.warn(e));
    } catch (e) {
      console.error(e);
      const m = e.code === 'no-assets' ? 'Recordings can be stored only where this page has file storage, which is when you open it as its owner on claude.ai. Nothing was saved.'
        : e.code === 'too-long' ? 'That recording is too long to store (about 5 minutes is the limit). Trim it and try again.'
        : e.code === 'quota_or_state' ? 'The storage for this notebook is full. Delete old recordings in Recently deleted, then try again.'
        : 'Saving the recording failed (' + esc(e.code || e.message || 'unknown') + '). Try again in a moment.';
      if (rec && rec.blob) rec = null;
      drawAudio(m);
    }
  }
  async function startRec() {
    let stream;
    try { stream = await G.openMic(); }
    catch (e) {
      if (G.STANDALONE) { drawAudio('<b>The microphone is blocked for this site.</b> Allow it in your browser: on iPhone, tap aA in the address bar, then Website Settings, then Microphone. On Android, tap the icon left of the address, then Permissions. Then press Record again.'); return; }
      const desk = await (window.claude && window.claude.use ? window.claude.use('desktop') : null);
      const st = desk && desk.install ? await desk.install.state().catch(() => 'unavailable') : 'unavailable';
      drawAudio(`<b>The microphone is not available in this window.</b> The Claude viewer does not give pages microphone access. Record with your phone's voice memo app or any recorder, then use Import a recording. On Android the import button can open the recorder directly.${st === 'available' ? ' In the Claude desktop app you can also install this notebook as an app, which may allow recording: <button type="button" class="lnk" id="instApp">Install as app</button>' : st === 'installed' ? ' This notebook is installed as a desktop app, which may allow recording: <button type="button" class="lnk" id="openApp">Open the app</button>' : ''}`);
      const i = $('#instApp'); if (i) i.onclick = () => desk.install.request().catch(() => {});
      const o = $('#openApp'); if (o) o.onclick = () => desk.install.open && desk.install.open().catch(() => {});
      return;
    }
    const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    const mt = types.find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 160000 } : undefined);
    const chunks = [];
    const c = G.actx(), an = c.createAnalyser(); an.fftSize = 1024;
    c.createMediaStreamSource(stream).connect(an);
    rec = { mr, stream, chunks, t0: performance.now(), acc: 0, paused: false };
    mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach(t => t.stop());
      const blob = new Blob(chunks, { type: mr.mimeType || mt || 'audio/webm' });
      rec.blob = blob;
      try { const buf = await decodeBlob(blob); rec = null; await keepAudio(blob, buf, 'recording'); }
      catch (e) { console.error(e); rec = null; drawAudio('The recording could not be read back. Try again, or import a file instead.'); }
    };
    mr.start(1000);
    $('#audio').innerHTML = `<div class="recording"><span class="rdot live"></span><span class="mono lg" id="rcT">0:00</span><canvas id="rcLvl" width="300" height="36" aria-hidden="true"></canvas>
      <button type="button" class="btn ghost" id="rcPause">Pause</button><button type="button" class="btn primary" id="rcStop">Stop and save</button></div>
      <p class="small muted">Play the riff close to the microphone. Silence before and after is fine.</p>`;
    const lvl = $('#rcLvl'), g = lvl.getContext('2d'), data = new Uint8Array(an.fftSize), hist2 = [];
    const ink = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#2E4A3B';
    const tick = () => {
      if (!rec || !$('#rcT')) return;
      const el = rec.acc + (rec.paused ? 0 : performance.now() - rec.t0);
      $('#rcT').textContent = fmtDur(el / 1000);
      an.getByteTimeDomainData(data); let m = 0; for (const v of data) m = Math.max(m, Math.abs(v - 128));
      hist2.push(rec.paused ? 0 : m / 128); if (hist2.length > 75) hist2.shift();
      g.clearRect(0, 0, 300, 36); g.fillStyle = ink;
      hist2.forEach((v, i) => { const h = Math.max(1, v * 34); g.fillRect(i * 4, 18 - h / 2, 2.5, h); });
      requestAnimationFrame(tick);
    };
    tick();
    $('#rcPause').onclick = e => {
      if (!rec.paused) { mr.pause(); rec.acc += performance.now() - rec.t0; rec.paused = true; e.target.textContent = 'Resume'; }
      else { mr.resume(); rec.t0 = performance.now(); rec.paused = false; e.target.textContent = 'Pause'; }
    };
    $('#rcStop').onclick = () => { $('#audio').innerHTML = '<p class="muted">Finishing the recording…</p>'; mr.stop(); };
  }

  /* ---------- playback ---------- */
  async function togglePlay() {
    if (T.playing) { T.playing = false; stopRiffAudio(); const b = $('#aPlay'); if (b) b.textContent = 'Play'; const b2 = $('#tPlay'); if (b2) b2.textContent = 'Play tab'; return; }
    const c = G.actx(); if (!c) return;
    T.playing = true;
    const useRec = r.audio && T.listen !== 'tab', useTab = !r.audio || T.listen !== 'rec';
    const startPos = T.pos >= totalLen() - 0.05 ? 0 : T.pos;
    const t0 = c.currentTime + 0.08, rate = T.rate;
    if (useRec) {
      const url = await audioURL(r.audio);
      if (!audioEl) audioEl = new Audio();
      if (audioEl.src !== new URL(url, location.href).href) audioEl.src = url;
      audioEl.playbackRate = rate; audioEl.preservesPitch = true;
      audioEl.volume = useTab ? 0.7 : 1;
      audioEl.currentTime = startPos;
      try { await audioEl.play(); } catch (e) { console.warn(e); }
    }
    if (useTab) {
      r.tab.notes.filter(n => n.t + 0.01 >= startPos).forEach(n => {
        const when = t0 + (n.t - startPos) / rate, m = pitch(n);
        const node = G.pluck(m, when, n.tech === 'h' || n.tech === 'p' || n.tech === 's' ? 0.35 : 0.5, Math.max(0.25, n.d / rate + 0.15));
        if (!node) return;
        if (n.tech === 'b') node.src.detune.setTargetAtTime((n.to || 2) * 100, when + 0.06, 0.05);
        if (n.tech === 'v') { for (let k = 0; k < 8; k++) node.src.detune.setValueAtTime(k % 2 ? 25 : -25, when + 0.15 + k * 0.09); }
        synthNodes.push(node);
      });
    }
    const b = $('#aPlay'); if (b) b.textContent = 'Pause';
    const b2 = $('#tPlay'); if (b2) b2.textContent = 'Stop';
    const tick = () => {
      if (!T.playing) return;
      const pos = useRec ? audioEl.currentTime : startPos + (c.currentTime - t0) * rate;
      setPos(Math.max(startPos, pos));
      const end = useRec ? audioEl.ended : pos > totalLen();
      if (end) { T.playing = false; stopRiffAudio(); T.pos = 0; const bb = $('#aPlay'); if (bb) bb.textContent = 'Play'; const bt = $('#tPlay'); if (bt) bt.textContent = 'Play tab'; return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }
  function setPos(t) {
    T.pos = t;
    const ph = $('#phead'); if (ph) ph.style.transform = `translateX(${t * T.pps}px)`;
    const at = $('#aTime'); if (at && r.audio) at.textContent = fmtDur(t) + ' / ' + fmtDur(r.audio.dur);
    const w = $('#tabwrap');
    if (w && T.playing) { const x = t * T.pps; if (x > w.scrollLeft + w.clientWidth - 60 || x < w.scrollLeft) w.scrollLeft = x - 60; }
  }
  const totalLen = () => Math.max(r.audio ? r.audio.dur : 0, ...r.tab.notes.map(n => n.t + n.d), 0) ;

  /* ---------- tab drawing ---------- */
  const RH = 30, RUL = 22;
  let waveH = 0;
  function drawTab() {
    const notes = r.tab.notes;
    waveH = r.audio ? 64 : 0;
    const len = Math.max(totalLen() + 2, 8);
    const W = Math.ceil(len * T.pps);
    const H = waveH + RUL + RH * 6 + 8;
    const bpm = r.bpm, beat = bpm ? 60 / bpm : null, sig = 4;
    let grid = '';
    if (beat) { for (let b = 0, t = 0; t < len; b++, t = b * beat) grid += `<span class="gl${b % sig === 0 ? ' bar' : ''}" style="left:${(t * T.pps).toFixed(1)}px"></span>`; }
    else { for (let s = 0; s < len; s++) grid += `<span class="gl${s % 5 === 0 ? ' bar' : ''}" style="left:${s * T.pps}px"></span>`; }
    let ruler = '';
    const stepS = T.pps > 200 ? 0.5 : T.pps < 70 ? 2 : 1;
    for (let s = 0; s < len; s += stepS) ruler += `<span class="rt" style="left:${s * T.pps}px">${fmtDur(s)}</span>`;
    const names = r.tuning.notes.map((m, i) => pcName(m + (r.capo || 0)));
    const wr = $('#tabwrap'), keepX = wr.scrollLeft;
    $('#tabin').style.width = W + 'px'; $('#tabin').style.height = H + 'px';
    $('#tabin').innerHTML = `${r.audio ? `<canvas id="wcv" class="wcv" width="${Math.min(W, 16000)}" height="${waveH * 2}" style="width:${W}px;height:${waveH}px"></canvas>` : ''}
      <div class="ruler" style="top:${waveH}px">${ruler}</div>
      <div class="staff" id="staff" style="top:${waveH + RUL}px;height:${RH * 6}px">
        ${grid}
        ${[0, 1, 2, 3, 4, 5].map(row => `<span class="sline" style="top:${row * RH + RH / 2}px"></span>`).join('')}
        ${notes.map(n => noteEl(n)).join('')}
      </div>
      <div class="phead" id="phead" style="height:${H}px;transform:translateX(${T.pos * T.pps}px)"></div>`;
    const sl = $('#slabels'); sl.style.paddingTop = (waveH + RUL) + 'px';
    sl.innerHTML = names.slice().reverse().map(n => `<span>${esc(n)}</span>`).join('');
    wr.scrollLeft = keepX;
    if (r.audio) drawWave(W);
    $$('[data-tool]').forEach(b => b.setAttribute('aria-checked', b.dataset.tool === T.tool));
    $('#tabwrap').classList.toggle('adding', T.tool === 'add');
    drawSel(); info();
  }
  async function drawWave(W) {
    const cv = $('#wcv'); if (!cv) return;
    let buf; try { buf = await decodedFor(r); } catch (e) { return; }
    if (!buf || !$('#wcv')) return;
    const g = cv.getContext('2d'), cw = cv.width, ch = cv.height;
    const d = buf.getChannelData(0), spp = buf.sampleRate / T.pps * (W / cw);
    g.clearRect(0, 0, cw, ch);
    g.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--sage').trim() || '#7F9172';
    let mx = 0; for (let i = 0; i < d.length; i += 64) mx = Math.max(mx, Math.abs(d[i]));
    for (let x = 0; x < cw; x++) {
      const a = Math.floor(x * spp), b = Math.min(d.length, Math.floor((x + 1) * spp)); let m = 0;
      for (let i = a; i < b; i += 8) { const v = Math.abs(d[i]); if (v > m) m = v; }
      const h = Math.max(1, (mx ? m / mx : 0) * (ch - 4)); g.fillRect(x, (ch - h) / 2, 1, h);
    }
  }
  function techLabel(n) {
    if (!n.tech) return '';
    if (n.tech === 'b') return '';
    if (n.tech === 'v') return '';
    const prev = prevOnString(n);
    if (n.tech === 's') return prev && prev.f > n.f ? '\\' : '/';
    return n.tech;
  }
  function prevOnString(n) { let best = null; r.tab.notes.forEach(o => { if (o !== n && o.s === n.s && o.t < n.t && (!best || o.t > best.t)) best = o; }); return best; }
  function noteEl(n) {
    const row = 5 - n.s, x = n.t * T.pps, w = Math.max(4, n.d * T.pps);
    const tl = techLabel(n), suf = n.tech === 'b' ? 'b' + (n.f + (n.to || 2)) : n.tech === 'v' ? '~' : '';
    return `<span class="nn${T.sel.has(n.id) ? ' sel' : ''}${n.conf != null && n.conf < 0.5 ? ' unsure' : ''}${n.auto && n.tech ? ' guess' : ''}" data-n="${n.id}" style="left:${x.toFixed(1)}px;top:${row * RH + 3}px" title="${esc(noteName(pitch(n)))}${n.conf != null ? ', confidence ' + Math.round(n.conf * 100) + '%' : ''}">
      <span class="tdur" style="width:${w.toFixed(1)}px"></span><span class="tf">${tl ? `<i>${esc(tl)}</i>` : ''}${n.f}${suf ? `<i>${esc(suf)}</i>` : ''}</span></span>`;
  }
  function info() {
    const n = r.tab.notes.length;
    const el = $('#tabinfo'); if (!el) return;
    if (!n) { el.innerHTML = T.tool === 'add' ? 'Tap a string line to add a note there, then type the fret number.' : 'No notes yet. Switch to Add notes, or transcribe the recording.'; return; }
    const unsure = r.tab.notes.filter(x => x.conf != null && x.conf < 0.5).length;
    const src = r.tab.at ? `Transcribed ${fmtDate(r.tab.at)}${r.tab.edits ? ', ' + r.tab.edits + ' manual edit' + (r.tab.edits > 1 ? 's' : '') + ' since' : ''}. ` : '';
    el.innerHTML = `${n} note${n > 1 ? 's' : ''}. ${src}${unsure ? unsure + ' uncertain note' + (unsure > 1 ? 's are' : ' is') + ' drawn with a dashed edge. ' : ''}Keys: digits set the fret, arrow up and down change string, left and right nudge timing, H P S B V add techniques, Delete removes, Space plays.`;
  }
  function drawSel() {
    const p = $('#selpanel'); if (!p) return;
    const sel = r.tab.notes.filter(n => T.sel.has(n.id));
    if (!sel.length) { p.innerHTML = `<button type="button" class="btn ghost sm" id="tPlay">${T.playing ? 'Stop' : 'Play tab'}</button><label class="chk"><input type="checkbox" id="kp"${T.keepPitch ? ' checked' : ''}> Keep the pitch when moving a note to another string</label>${r.bpm ? `<label class="chk"><input type="checkbox" id="snp"${T.snap ? ' checked' : ''}> Snap new notes to sixteenths</label>` : ''}`; bindSelPanel(); return; }
    const n = sel[0];
    p.innerHTML = `<span class="small"><b>${sel.length > 1 ? sel.length + ' notes' : noteName(pitch(n))}</b>${sel.length === 1 && n.conf != null ? ' <span class="muted">' + Math.round(n.conf * 100) + '% sure</span>' : ''}</span>
      ${sel.length === 1 ? `<label class="fld inline">String<select id="spS">${[5, 4, 3, 2, 1, 0].map(s => `<option value="${s}"${s === n.s ? ' selected' : ''}>${6 - s} (${esc(pcName(openM()[s]))})</option>`).join('')}</select></label>
      <span class="fld inline">Fret <button type="button" class="ib" data-fr="-1" aria-label="Fret down">&minus;</button><span class="mono">${n.f}</span><button type="button" class="ib" data-fr="1" aria-label="Fret up">+</button></span>` : ''}
      <span class="fld inline">Time <button type="button" class="ib" data-nt="-1" aria-label="Earlier">&lsaquo;</button><button type="button" class="ib" data-nt="1" aria-label="Later">&rsaquo;</button></span>
      <span class="fld inline">Length <button type="button" class="ib" data-nd="-1" aria-label="Shorter">&minus;</button><button type="button" class="ib" data-nd="1" aria-label="Longer">+</button></span>
      ${sel.length === 1 && n.tech === 'b' ? `<span class="fld inline">Bend <button type="button" class="ib" data-bd="1">half</button><button type="button" class="ib" data-bd="2">full</button></span>` : ''}
      <button type="button" class="btn ghost sm" id="tPlay">${T.playing ? 'Stop' : 'Play tab'}</button>`;
    bindSelPanel();
  }
  function bindSelPanel() {
    const p = $('#selpanel');
    const tp = $('#tPlay'); if (tp) tp.onclick = () => { if (r.audio && T.listen === 'rec' && !T.playing) T.listen = 'tab'; togglePlay(); };
    const kp = $('#kp'); if (kp) kp.onchange = e => T.keepPitch = e.target.checked;
    const sn = $('#snp'); if (sn) sn.onchange = e => T.snap = e.target.checked;
    const ss = $('#spS'); if (ss) ss.onchange = e => moveString(+e.target.value, true);
    p.onclick = e => {
      const b = e.target.closest('[data-fr],[data-nt],[data-nd],[data-bd]'); if (!b) return;
      if (b.dataset.fr) setFretDelta(+b.dataset.fr);
      if (b.dataset.nt) nudge(+b.dataset.nt);
      if (b.dataset.nd) { mark(); selNotes().forEach(n => n.d = clamp(n.d + +b.dataset.nd * step(), 0.05, 20)); edited(); }
      if (b.dataset.bd) { mark(); selNotes().forEach(n => n.to = +b.dataset.bd); edited(); }
    };
  }
  const selNotes = () => r.tab.notes.filter(n => T.sel.has(n.id));
  const step = () => r.bpm ? 60 / r.bpm / 4 : 0.05;
  const snapT = t => (r.bpm && T.snap) ? Math.round(t / step()) * step() : Math.round(t * 100) / 100;
  function edited() { r.tab.edits = (r.tab.edits || 0) + 1; r.tab.notes.sort((a, b) => a.t - b.t || a.s - b.s); persist(); drawTab(); }
  function setFret(f) { mark(); selNotes().forEach(n => { n.f = clamp(f, 0, 24); n.conf = 1; T.lastFret = n.f; }); edited(); const ns = selNotes(); if (ns.length === 1) G.pluck(pitch(ns[0]), null, 0.5, 1); }
  function setFretDelta(d) { mark(); selNotes().forEach(n => { n.f = clamp(n.f + d, 0, 24); n.conf = 1; }); edited(); }
  function nudge(d) { mark(); selNotes().forEach(n => { n.t = Math.max(0, Math.round((n.t + d * step()) * 1000) / 1000); }); edited(); }
  function moveString(s, abs) {
    mark();
    selNotes().forEach(n => {
      const ns = abs ? s : clamp(n.s + s, 0, 5); if (ns === n.s) return;
      if (T.keepPitch) { const f = pitch(n) - openM()[ns]; if (f < 0 || f > 24) return; n.s = ns; n.f = f; }
      else n.s = ns;
      n.conf = 1;
    });
    edited();
  }
  function setTech(k) {
    if (!T.sel.size) { G.toast('Select a note first'); return; }
    mark();
    selNotes().forEach(n => {
      if (k === 'x') { delete n.tech; delete n.to; }
      else if (k === 'b') { n.tech = n.tech === 'b' ? undefined : 'b'; n.to = n.to || 2; }
      else n.tech = n.tech === k ? undefined : k;
      if (!n.tech) delete n.tech;
      n.auto = false;
    });
    edited();
  }

  /* ---------- pointer interaction on the staff ---------- */
  const wrap = $('#tabwrap');
  let drag = null;
  wrap.addEventListener('pointerdown', e => {
    const staff = $('#staff'); if (!staff) return;
    const sr = staff.getBoundingClientRect();
    const inStaff = e.clientY >= sr.top && e.clientY <= sr.bottom;
    const ne = e.target.closest('.nn');
    if (ne) {
      const id = ne.dataset.n;
      if (e.shiftKey || e.metaKey || e.ctrlKey) { T.sel.has(id) ? T.sel.delete(id) : T.sel.add(id); }
      else if (!T.sel.has(id)) { T.sel.clear(); T.sel.add(id); }
      const n = r.tab.notes.find(x => x.id === id);
      G.pluck(pitch(n), null, 0.45, 0.8);
      drag = { x: e.clientX, y: e.clientY, moved: false, orig: selNotes().map(x => ({ n: x, t: x.t, s: x.s, f: x.f })), id: e.pointerId };
      try { wrap.setPointerCapture(e.pointerId); } catch (er) {}
      $$('.nn', staff).forEach(el => el.classList.toggle('sel', T.sel.has(el.dataset.n)));
      drawSel();
      e.preventDefault();
      return;
    }
    if (!inStaff) {
      const ir = $('#tabin').getBoundingClientRect();
      const t = (e.clientX - ir.left) / T.pps; setPos(Math.max(0, t));
      if (T.playing) { togglePlay(); togglePlay(); }
      return;
    }
    if (T.tool === 'add') {
      const t = snapT(Math.max(0, (e.clientX - sr.left) / T.pps));
      const row = clamp(Math.floor((e.clientY - sr.top) / RH), 0, 5), s = 5 - row;
      mark();
      const n = { id: uid('n'), t, d: r.bpm ? 60 / r.bpm / 2 : 0.3, s, f: T.lastFret || 0, conf: 1 };
      r.tab.notes.push(n); T.sel.clear(); T.sel.add(n.id);
      G.pluck(pitch(n), null, 0.45, 0.8);
      edited(); wrap.focus({ preventScroll: true });
    } else if (T.sel.size) { T.sel.clear(); drawTab(); }
  });
  wrap.addEventListener('pointermove', e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    if (!drag.moved) { drag.moved = true; mark(); }
    const dt = dx / T.pps, ds = -Math.round(dy / RH);
    drag.orig.forEach(o => {
      o.n.t = Math.max(0, snapT(o.t + dt));
      const ns = clamp(o.s + ds, 0, 5);
      if (ns !== o.s && T.keepPitch) { const f = openM()[o.s] + o.f - openM()[ns]; if (f >= 0 && f <= 24) { o.n.s = ns; o.n.f = f; } }
      else if (!T.keepPitch) o.n.s = ns;
      else { o.n.s = o.s; o.n.f = o.f; }
      const el = $(`.nn[data-n="${o.n.id}"]`);
      if (el) { el.style.left = (o.n.t * T.pps) + 'px'; el.style.top = ((5 - o.n.s) * RH + 3) + 'px'; el.querySelector('.tf').textContent = o.n.f; }
    });
  });
  const endDrag = () => { if (!drag) return; if (drag.moved) { selNotes().forEach(n => n.conf = Math.max(n.conf || 0, 0.9)); edited(); } drag = null; };
  wrap.addEventListener('pointerup', endDrag); wrap.addEventListener('pointercancel', endDrag);

  /* keyboard */
  G.keyTarget = {
    undo, redo, space: togglePlay,
    key(e) {
      if (!T.sel.size) return false;
      if (/^\d$/.test(e.key)) {
        T.digits += e.key; clearTimeout(T.digitT);
        const v = parseInt(T.digits, 10);
        setFret(Math.min(v, 24));
        if (T.digits.length >= 2 || v > 2) T.digits = ''; else T.digitT = setTimeout(() => { T.digits = ''; }, 700);
        return true;
      }
      const k = e.key.toLowerCase();
      if (e.key === 'ArrowUp') { moveString(1); return true; }
      if (e.key === 'ArrowDown') { moveString(-1); return true; }
      if (e.key === 'ArrowLeft') { nudge(e.shiftKey ? -4 : -1); return true; }
      if (e.key === 'ArrowRight') { nudge(e.shiftKey ? 4 : 1); return true; }
      if (e.key === 'Delete' || e.key === 'Backspace') { delSel(); return true; }
      if (e.key === 'Escape') { T.sel.clear(); drawTab(); return true; }
      if (['h', 'p', 's', 'b', 'v'].includes(k) && !e.metaKey && !e.ctrlKey) { setTech(k); return true; }
      return false;
    },
    selectAll() { r.tab.notes.forEach(n => T.sel.add(n.id)); drawTab(); }
  };
  function delSel() { if (!T.sel.size) return; mark(); r.tab.notes = r.tab.notes.filter(n => !T.sel.has(n.id)); T.sel.clear(); edited(); }
  $$('[data-tool]').forEach(b => b.onclick = () => { T.tool = b.dataset.tool; drawTab(); });
  $$('[data-tech]').forEach(b => b.onclick = () => setTech(b.dataset.tech));
  $('#tDel').onclick = delSel;
  $('#tUndo').onclick = undo; $('#tRedo').onclick = redo;
  $('#tQuant').onclick = () => {
    if (!r.bpm) { G.toast('Set a tempo first, then notes can snap to it'); $('#rBpm').focus(); return; }
    const list = T.sel.size ? selNotes() : r.tab.notes; mark();
    list.forEach(n => { n.t = Math.round(n.t / step()) * step(); n.d = Math.max(step(), Math.round(n.d / step()) * step()); });
    edited(); G.toast('Snapped ' + list.length + ' note' + (list.length > 1 ? 's' : '') + ' to sixteenths at ' + r.bpm + ' bpm');
  };
  const zoom = f => { const w = $('#tabwrap'); const c = (w.scrollLeft + w.clientWidth / 2) / T.pps; T.pps = clamp(Math.round(T.pps * f), 40, 600); LIB.settings.pps = T.pps; G.saveSettings(); drawTab(); w.scrollLeft = c * T.pps - w.clientWidth / 2; };
  $('#zIn').onclick = () => zoom(1.4); $('#zOut').onclick = () => zoom(1 / 1.4);
  wrap.addEventListener('wheel', e => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15); } }, { passive: false });
  $('#tCopy').onclick = () => G.copyText(asciiTab(r));
  $('#tTxt').onclick = () => G.download(G.fileName(G.title(r)) + '-tab.txt', asciiTab(r));
  $('#tXml').onclick = () => { if (!r.tab.notes.length) { G.toast('The tab is empty'); return; } G.download(G.fileName(G.title(r)) + '.musicxml', musicXML(r), 'application/vnd.recordare.musicxml+xml'); };

  /* ---------- transcription ---------- */
  function transcribeDialog() {
    const had = r.tab.notes.length && (r.tab.edits || !r.tab.at);
    const d = G.dialog({
      title: 'Transcribe to tab',
      body: `<p>The page listens to the recording with Basic Pitch, an open model from Spotify that runs here in your browser, then picks strings and frets for ${esc(tLabel(r.tuning))}${r.capo ? ' with capo ' + r.capo : ''}.</p>
        <p class="small muted">${G.calibProfile && G.calibProfile() && G.calibProfile().v === window.GLListen.PROFILE_V ? 'It uses the settings learnt from your calibration takes.' : 'It has not been calibrated to your guitar yet. <a href="#calibrate">Calibrate</a> with a few test riffs to cut wrong notes.'} Hammer-ons, slides and bends are guesses and are marked so you can check them.</p>
        <label class="fld">What you played<select id="txMode"><option value="single">Single notes, one string at a time</option><option value="mixed">Mixed: notes, let-ring, a few chords</option><option value="chords">Mostly strummed chords</option></select></label>
        <label class="fld">Detail<select id="txSens"><option value="few">Fewer notes, only clear ones</option><option value="mid" selected>Balanced</option><option value="many">More notes, including quiet ones</option></select></label>
        <label class="fld">Highest fret to use<select id="txMax"><option value="7">7</option><option value="12" selected>12</option><option value="15">15</option><option value="20">20</option></select></label>
        <label class="chk"><input type="checkbox" id="txOpen" checked> Prefer open strings</label>
        ${r.bpm ? `<label class="chk"><input type="checkbox" id="txQ"> Snap notes to sixteenths at ${r.bpm} bpm</label>` : ''}
        ${had ? '<p class="note">This replaces the current tab. Undo brings it back.</p>' : ''}
        <div id="txProg"></div>`,
      actions: [{ label: 'Cancel', fn: () => { cancelTx = true; } }, { label: 'Transcribe', kind: 'primary', fn: dd => { runTx(dd); return false; } }]
    });
    const last = r.tab.settings || {};
    $('#txMode').value = last.mode || LIB.settings.txMode || 'mixed';
    if (last.sens) $('#txSens').value = last.sens;
  }
  let cancelTx = false;
  async function runTx(dd) {
    cancelTx = false;
    const opt = { mode: $('#txMode').value, sens: $('#txSens').value, maxFret: +$('#txMax').value, preferOpen: $('#txOpen').checked, quant: $('#txQ') && $('#txQ').checked };
    LIB.settings.txMode = opt.mode; G.saveSettings();
    const prog = $('#txProg');
    const btn = dd.el.querySelector('.dlg-f .primary'); btn.disabled = true;
    const say = (t, p) => { prog.innerHTML = `<div class="bar"><span style="width:${Math.round((p || 0) * 100)}%"></span></div><p class="small">${esc(t)}</p>`; };
    try {
      const buf = await decodedFor(r);
      const heard = await G.hear(buf, r.tuning, r.capo, opt, say, () => cancelTx);
      if (!heard) return;
      say('Choosing strings and frets', 0.96);
      const notes = toTab(heard.notes, r, opt);
      mark();
      r.tab = { notes, at: Date.now(), edits: 0, settings: opt, engine: 'basic-pitch, ' + heard.backend + (heard.cents ? ', pitch corrected ' + heard.cents + ' cents' : '') + (heard.calibrated ? ', calibrated' : '') };
      T.sel.clear(); persist(); drawTab(); drawAudio();
      dd.close();
      const m = notes.length ? notes.reduce((a, n) => a + n.conf, 0) / notes.length : 0;
      G.toast(notes.length ? `Found ${notes.length} notes. ${m >= 0.7 ? 'Most look clear.' : m >= 0.5 ? 'Some are uncertain, shown dashed.' : 'Many are uncertain, so check them by ear.'}` : 'No notes found. Try More notes, or a louder recording.');
    } catch (e) {
      console.error(e);
      say('Transcription failed: ' + (e.message || e) + '. The recording and current tab are unchanged.', 0);
      btn.disabled = false;
    }
  }

  drawAudio();
  drawTab();
  if (mode === 'riff' && !r.audio && (G.STANDALONE || !G.isPhone())) setTimeout(() => { const b = $('#recGo'); b && b.focus(); }, 50);
}

/* the whole listening pass, shared by transcription and calibration.
   buf: decoded AudioBuffer. Returns raw notes (times in the original recording) plus what was measured. */
async function toMono22k(buf) {
  const sr = 22050, len = Math.ceil(buf.duration * sr);
  const off = new OfflineAudioContext(1, len, sr), src = off.createBufferSource(); src.buffer = buf; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}
async function hear(buf, tuning, capo, opt, say, cancelled, keep) {
  say = say || (() => {}); cancelled = cancelled || (() => false);
  say('Loading the model, about 3 MB the first time', 0.02);
  await loadTranscriber();
  if (cancelled()) return null;
  say('Preparing the audio', 0.06);
  let x = await toMono22k(buf);
  const L = window.GLListen;
  let an = await window.GLTranscriber.analyse(x, p => say('Listening, ' + Math.round(p * 100) + '%', 0.08 + p * 0.42));
  if (cancelled()) return null;
  const cents = L.tuningCents(an);
  let rate = 1;
  if (Math.abs(cents) >= 12) {
    rate = Math.pow(2, -cents / 1200);
    const what = `Your guitar sounds about ${Math.abs(cents)} cents ${cents > 0 ? 'sharp' : 'flat'} of standard pitch. Correcting that and listening again`;
    x = L.shiftPitch(x, rate);
    an = await window.GLTranscriber.analyse(x, p => say(what + ', ' + Math.round(p * 100) + '%', 0.5 + p * 0.42));
    if (cancelled()) return null;
  } else say('Listening, 100%', 0.92);
  const onset = L.onsetCurve(x, an.frames.length);
  const profile = G.calibProfile ? G.calibProfile() : null;
  const P = L.settingsFor(profile, opt.mode, opt.sens);
  const open = tuning.notes.map(m => m + (capo || 0));
  const lo = Math.min(...open), hi = Math.max(...open) + (opt.maxFret || 15);
  const notes = L.decode(an, onset, P, lo, hi);
  notes.forEach(n => { n.startTimeSeconds *= rate; n.durationSeconds *= rate; });
  return { notes, cents: rate === 1 ? 0 : cents, measured: cents, rate, backend: an.backend, calibrated: !!(profile && profile.v === window.GLListen.PROFILE_V), lo, hi, packed: keep ? L.pack(an, onset) : null };
}
G.hear = hear;
/* microphone with the phone's voice processing switched off: it damps and smears guitar notes */
G.openMic = () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
G.recMime = () => ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => window.MediaRecorder && MediaRecorder.isTypeSupported(t)) || '';
G.isPhone = () => window.matchMedia && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 900; G.decodedFor = decodedFor; G.decodeBlob = decodeBlob; G.storeAudio = storeAudio; G.audioURL = audioURL;

/* load the model bundle (TensorFlow.js + Basic Pitch + weights), shipped with this page */
let txP = null;
function loadTranscriber() {
  if (window.GLTranscriber && window.GLTranscriber.analyse) return Promise.resolve();
  if (txP) return txP;
  txP = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'transcriber.js'; s.onload = () => window.GLTranscriber ? res() : rej(new Error('model did not load')); s.onerror = () => { txP = null; rej(new Error('could not load the model file')); }; document.head.appendChild(s); });
  return txP;
}

/* ---------- from detected notes to tab ---------- */
function toTab(raw, r, opt) {
  const open = r.tuning.notes.map(m => m + (r.capo || 0));
  const lo = Math.min(...open), hi = Math.max(...open) + opt.maxFret;
  /* raw notes come already cleaned by GLListen.decode: picked attacks only, overtones and ringing strings removed */
  const ns = raw.map(n => ({ t: n.startTimeSeconds, d: n.durationSeconds, p: n.pitchMidi, a: n.amplitude, o: n.onsetProb == null ? 0.6 : n.onsetProb, b: n.pitchBends || [], soft: !!n.soft, atk: n.attack || 0 }))
    .filter(n => n.p >= lo && n.p <= hi);
  ns.sort((a, b) => a.t - b.t || a.p - b.p);
  /* group notes struck together (a strum takes up to about 80 ms) */
  const groups = [];
  ns.forEach(n => { const g = groups[groups.length - 1]; if (g && n.t - g.t < 0.08 && g.ns.length < 6 && !g.ns.some(x => x.p === n.p)) g.ns.push(n); else groups.push({ t: n.t, ns: [n] }); });
  /* beam search over string and fret choices */
  const MAXF = opt.maxFret;
  function options(g) {
    const out = [];
    const rec = (i, used, pick) => {
      if (out.length > 400) return;
      if (i === g.ns.length) { out.push(pick.slice()); return; }
      for (let s = 0; s < 6; s++) { if (used & (1 << s)) continue; const f = g.ns[i].p - open[s]; if (f < 0 || f > MAXF) continue; pick.push({ s, f }); rec(i + 1, used | (1 << s), pick); pick.pop(); }
    };
    rec(0, 0, []);
    return out.map(pk => {
      const fr = pk.filter(x => x.f > 0).map(x => x.f);
      const span = fr.length ? Math.max(...fr) - Math.min(...fr) : 0;
      let c = 0;
      pk.forEach(x => { c += x.f * 0.035; if (x.f === 0 && opt.preferOpen) c -= 0.18; });
      if (span > 4) c += 2 + (span - 4) * 0.8;
      return { pk, c, hp: fr.length ? Math.min(...fr) : null };
    }).filter(o => o.c < 9);
  }
  let beam = [{ c: 0, hp: null, path: [], last: {} }];
  groups.forEach((g, gi) => {
    let opts = options(g);
    /* notes that cannot all be fretted at once: drop the weakest until they fit */
    while (!opts.length && g.ns.length > 1) { g.ns.sort((a, b) => (b.o + b.a) - (a.o + a.a)); g.ns.pop(); g.ns.sort((a, b) => a.p - b.p); opts = options(g); }
    if (!opts.length) { beam.forEach(b => b.path.push(null)); return; }
    const prevG = groups[gi - 1];
    const legato = prevG && g.ns.length === 1 && prevG.ns.length === 1 && g.ns[0].soft && g.t - (prevG.ns[0].t + prevG.ns[0].d) < 0.08 && Math.abs(g.ns[0].p - prevG.ns[0].p) <= 7;
    const next = [];
    beam.forEach(b => opts.forEach(o => {
      let c = b.c + o.c;
      if (o.hp != null && b.hp != null) c += 0.3 * Math.abs(o.hp - b.hp);
      o.pk.forEach(x => { const L = b.last[x.s]; if (L && L.end > g.t + 0.06) c += 0.25; });
      if (legato) { const pv = b.path[b.path.length - 1]; if (pv && pv.pk[0].s === o.pk[0].s) c -= 0.9; }
      const last = Object.assign({}, b.last); o.pk.forEach((x, i) => last[x.s] = { end: g.ns[i].t + g.ns[i].d });
      next.push({ c, hp: o.hp == null ? b.hp : o.hp, path: b.path.concat([o]), last });
    }));
    next.sort((a, b) => a.c - b.c);
    beam = next.slice(0, 48);
  });
  const best = beam[0];
  const out = [];
  groups.forEach((g, gi) => {
    const o = best.path[gi]; if (!o) return;
    g.ns.forEach((n, i) => {
      const conf = clamp(0.15 + 0.55 * n.o + 0.35 * n.a - (g.ns.length > 3 ? 0.06 : 0), 0, 1);
      out.push({ id: uid('n'), t: Math.round(n.t * 1000) / 1000, d: Math.round(n.d * 1000) / 1000, s: o.pk[i].s, f: o.pk[i].f, conf: Math.round(conf * 100) / 100, _p: n.p, _b: n.b, _o: n.o, _g: g.ns.length, _soft: n.soft });
    });
  });
  /* techniques. Pitch curves are in thirds of a semitone, measured from the note's own start,
     so a guitar slightly out of tune no longer looks bent. Only clear cases are marked. */
  const med = a => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
  out.sort((a, b) => a.t - b.t);
  out.forEach((n, i) => {
    const bs = n._b;
    if (n._g === 1 && bs.length >= 10) {
      const base = med(bs.slice(1, 4)), dev = bs.slice(4).map(v => v - base);
      const up = dev.filter(v => v >= 2).length, mx = Math.max(...dev);
      if (mx >= 2 && up >= 5 && up >= dev.length * 0.3 && Math.abs(base) <= 1) {
        n.tech = 'b'; n.to = clamp(Math.round(mx / 3), 1, 3); n.auto = true; n.conf = Math.max(0, n.conf - 0.1);
      } else if (bs.length >= 30) {
        let swings = 0, side = 0;
        dev.forEach(v => { const sg = v >= 1 ? 1 : v <= -1 ? -1 : 0; if (sg && sg !== side) { if (side) swings++; side = sg; } });
        if (swings >= 4) { n.tech = 'v'; n.auto = true; }
      }
    }
    if (n.tech || n._g > 1 || !n._soft) return;
    let pv = null; for (let j = i - 1; j >= 0; j--) if (out[j].s === n.s) { pv = out[j]; break; }
    if (!pv || pv._g > 1) return;
    const gap = n.t - (pv.t + pv.d), iv = n._p - pv._p;
    if (gap > 0.08 || iv === 0 || Math.abs(iv) > 7) return;
    const tail = pv._b.slice(-5), head = pv._b.slice(1, 4);
    const glide = tail.length && head.length ? med(tail) - med(head) : 0;
    if (Math.sign(glide) === Math.sign(iv) && Math.abs(glide) >= 2) { n.tech = 's'; n.auto = true; n.conf = Math.max(0, n.conf - 0.1); }
    else if (Math.abs(iv) <= 5) { n.tech = iv > 0 ? 'h' : 'p'; n.auto = true; n.conf = Math.max(0, n.conf - 0.1); }
  });
  if (opt.quant && r.bpm) { const st = 60 / r.bpm / 4; out.forEach(n => { n.t = Math.round(n.t / st) * st; n.d = Math.max(st, Math.round(n.d / st) * st); }); }
  out.forEach(n => { delete n._p; delete n._b; delete n._o; delete n._g; delete n._soft; });
  return out;
}

/* ---------- export ---------- */
function asciiTab(r) {
  const open = r.tuning.notes.map(m => m + (r.capo || 0));
  const names = r.tuning.notes.map(m => pcName(m + (r.capo || 0)));
  const head = [G.title(r), 'Tuning ' + tLabel(r.tuning) + (r.capo ? ', capo ' + r.capo + ' (frets counted from the capo)' : '') + (r.bpm ? ', ' + r.bpm + ' bpm' : ''), 'h hammer-on, p pull-off, / \\ slide, b bend (target fret), ~ vibrato', ''];
  const notes = r.tab.notes.slice().sort((a, b) => a.t - b.t);
  if (!notes.length) return head.join('\n') + '(empty)\n';
  const unit = r.bpm ? 60 / r.bpm / 4 : 0.12;
  const cols = []; notes.forEach(n => { const c = cols[cols.length - 1]; if (c && n.t - c.t < 0.035) c.ns.push(n); else cols.push({ t: n.t, ns: [n] }); });
  const rows = [0, 1, 2, 3, 4, 5].map(() => '');
  let barAt = r.bpm ? 60 / r.bpm * 4 : null, nextBar = barAt;
  const prevOn = (n) => { let b = null; notes.forEach(o => { if (o.s === n.s && o.t < n.t && (!b || o.t > b.t)) b = o; }); return b; };
  cols.forEach((c, i) => {
    if (barAt) while (c.t >= nextBar - 0.01) { for (let s = 0; s < 6; s++) rows[s] += '|'; nextBar += barAt; }
    const cell = [0, 1, 2, 3, 4, 5].map(s => { const n = c.ns.find(x => x.s === s); if (!n) return ''; let t = String(n.f); if (n.tech === 'h' || n.tech === 'p') t = n.tech + t; if (n.tech === 's') { const p = prevOn(n); t = (p && p.f > n.f ? '\\' : '/') + t; } if (n.tech === 'b') t += 'b' + (n.f + (n.to || 2)); if (n.tech === 'v') t += '~'; return t; });
    const w = Math.max(...cell.map(x => x.length));
    const gapCols = i < cols.length - 1 ? clamp(Math.round((cols[i + 1].t - c.t) / unit), 1, 8) : 1;
    for (let s = 0; s < 6; s++) rows[s] += cell[s].padEnd(w, '-') + '-'.repeat(gapCols);
  });
  const width = 72, out = head.slice();
  for (let i = 0; i < rows[0].length; i += width) {
    for (let s = 5; s >= 0; s--) out.push(names[s].padEnd(2) + '|' + rows[s].slice(i, i + width) + '|');
    out.push('');
  }
  return out.join('\n');
}
function musicXML(r) {
  const bpm = r.bpm || 90, div = 4, st = 60 / bpm / 4, measure = 16;
  const open = r.tuning.notes.map(m => m + (r.capo || 0));
  const notes = r.tab.notes.slice().sort((a, b) => a.t - b.t);
  const cols = []; notes.forEach(n => { const q = Math.round(n.t / st); const c = cols[cols.length - 1]; if (c && c.q === q) c.ns.push(n); else cols.push({ q, ns: [n] }); });
  const STEP = ['C', 'C', 'D', 'D', 'E', 'F', 'F', 'G', 'G', 'A', 'A', 'B'], ALT = [0, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 0];
  const TYPES = [[16, 'whole', 0], [12, 'half', 1], [8, 'half', 0], [6, 'quarter', 1], [4, 'quarter', 0], [3, 'eighth', 1], [2, 'eighth', 0], [1, '16th', 0]];
  const fit = len => TYPES.find(t => t[0] <= len) || TYPES[TYPES.length - 1];
  const measures = []; let cur = [], pos = 0, mi = 0;
  const push = xml => cur.push(xml);
  const rest = len => { while (len > 0) { const room = measure - pos; const l = Math.min(len, room); const t = fit(l); push(`<note><rest/><duration>${t[0]}</duration><voice>1</voice><type>${t[1]}</type>${t[2] ? '<dot/>' : ''}</note>`); pos += t[0]; len -= t[0]; if (pos >= measure) { measures.push(cur); cur = []; pos = 0; } } };
  cols.forEach((c, i) => {
    const target = c.q;
    const now = mi * 0 + measures.length * measure + pos;
    if (target > now) rest(target - now);
    const nextQ = i < cols.length - 1 ? cols[i + 1].q : target + Math.max(1, Math.round(Math.max(...c.ns.map(n => n.d)) / st));
    let len = Math.max(1, Math.min(nextQ - target, Math.round(Math.max(...c.ns.map(n => n.d)) / st) || 1, measure - pos));
    const t = fit(len);
    c.ns.forEach((n, k) => {
      const m = open[n.s] + n.f, o = Math.floor(m / 12) - 1, p = ((m % 12) + 12) % 12;
      const tech = (n.tech === 'h' ? '<hammer-on type="stop">H</hammer-on>' : n.tech === 'p' ? '<pull-off type="stop">P</pull-off>' : '') + (n.tech === 'b' ? `<bend><bend-alter>${n.to || 2}</bend-alter></bend>` : '');
      push(`<note>${k ? '<chord/>' : ''}<pitch><step>${STEP[p]}</step>${ALT[p] ? '<alter>1</alter>' : ''}<octave>${o}</octave></pitch><duration>${t[0]}</duration><voice>1</voice><type>${t[1]}</type>${t[2] ? '<dot/>' : ''}<notations><technical><string>${6 - n.s}</string><fret>${n.f}</fret>${tech}</technical>${n.tech === 's' ? '<slide type="stop" line-type="solid"/>' : ''}</notations></note>`);
    });
    pos += t[0]; if (pos >= measure) { measures.push(cur); cur = []; pos = 0; }
  });
  if (cur.length) { if (pos < measure) rest(measure - pos); if (cur.length) measures.push(cur); }
  const tun = open.map((m, i) => `<staff-tuning line="${i + 1}"><tuning-step>${STEP[((m % 12) + 12) % 12]}</tuning-step>${ALT[((m % 12) + 12) % 12] ? '<tuning-alter>1</tuning-alter>' : ''}<tuning-octave>${Math.floor(m / 12) - 1}</tuning-octave></staff-tuning>`).join('');
  const x = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1"><work><work-title>${x(G.title(r))}</work-title></work>
<part-list><score-part id="P1"><part-name>Guitar</part-name></score-part></part-list>
<part id="P1">${measures.map((m, i) => `<measure number="${i + 1}">${i === 0 ? `<attributes><divisions>${div}</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>TAB</sign><line>5</line></clef><staff-details><staff-lines>6</staff-lines>${tun}${r.capo ? `<capo>${r.capo}</capo>` : ''}</staff-details></attributes><direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${bpm}</per-minute></metronome></direction-type><sound tempo="${bpm}"/></direction>` : ''}${m.join('')}</measure>`).join('\n')}
</part></score-partwise>`;
}
Object.assign(G, { viewRiffs, viewRiff, asciiTab, musicXML, toTab });
}
