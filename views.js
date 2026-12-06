/* Guitar notebook: shell, library views, editors */
{
const G = window.G;
const { $, $$, esc, uid, clamp, fmtDate, fmtDur, clone, noteName, pcName, sounding, chordName, shapeText, parseShape, tKey, tLetters, tLabel, snapTuning, diagram, LIB } = G;
const main = () => $('#main');
const MOODS = ['sad', 'atmospheric', 'warm', 'dreamy', 'bright', 'tense', 'hopeful', 'dark', 'nostalgic', 'calm', 'heavy', 'emo'];
const KIND_WORD = { chord: 'Chord', prog: 'Progression', riff: 'Riff', col: 'Collection' };

/* ---------- item helpers ---------- */
function newChord(base) {
  const c = G.current();
  return Object.assign({ id: uid('c'), kind: 'chord', name: '', frets: [null, 0, 0, 0, 0, 0], fingers: [], fingersAuto: true, barres: [], pos: 1, tuning: snapTuning(c.tuning), capo: c.capo, tags: [], notes: '', rating: 0, fav: false }, base || {});
}
function newProg(base) {
  const c = G.current();
  return Object.assign({ id: uid('p'), kind: 'prog', name: '', items: [], tuning: snapTuning(c.tuning), capo: c.capo, bpm: 72, timeSig: '4/4', key: '', tags: [], strum: '', difficulty: 0, song: '', notes: '', rating: 0, fav: false }, base || {});
}
function newRiff(base) {
  const c = G.current();
  return Object.assign({ id: uid('r'), kind: 'riff', name: '', audio: null, tuning: snapTuning(c.tuning), capo: c.capo, bpm: null, tags: [], notes: '', tab: { notes: [] }, rating: 0, fav: false }, base || {});
}
const progItem = ch => ({ k: uid('k'), name: ch.name || '', frets: ch.frets.slice(), fingers: (ch.fingers || []).slice(), fingersAuto: ch.fingersAuto !== false, barres: clone(ch.barres || []), pos: ch.pos || 0, beats: ch.beats || 4, ref: ch.kind === 'chord' ? ch.id : (ch.ref || null) });
function title(it) {
  if (!it) return '';
  if (it.name) return it.name;
  if (it.kind === 'chord') return chordName(sounding(it.frets, it.tuning, it.capo)) || 'Untitled chord';
  if (it.kind === 'prog') return 'Untitled progression';
  if (it.kind === 'riff') { const d = new Date(it.created || Date.now()); return 'Riff, ' + d.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()]; }
  return 'Untitled';
}
const chordTitle = (ch, tuning, capo) => ch.name || chordName(sounding(ch.frets, tuning, capo)) || shapeText(ch.frets);
const href = it => '#' + ({ chord: 'c', prog: 'p', riff: 'r', col: 'l' }[it.kind]) + '-' + it.id;
const tuningLine = it => esc(tLetters(it.tuning.notes)) + (it.capo ? ', capo ' + it.capo : '');
function allTags() {
  const s = new Set(MOODS);
  LIB.items.forEach(v => (v.tags || []).forEach(t => s.add(t)));
  return [...s];
}
Object.assign(G, { newChord, newProg, newRiff, progItem, title, href, chordTitle, MOODS });

/* ---------- toast, dialog ---------- */
let toastT = null;
function toast(msg, action) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button type="button" class="lnk">${esc(action.label)}</button>` : ''}`;
  t.classList.add('on');
  if (action) t.querySelector('button').onclick = () => { action.fn(); t.classList.remove('on'); };
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), action ? 7000 : 2600);
}
const dialogs = [];
function dialog(o) {
  const layer = $('#layer');
  const wrap = document.createElement('div');
  wrap.className = 'dlg-wrap' + (o.sheet ? ' sheet' : '');
  wrap.innerHTML = `<div class="dlg${o.wide ? ' wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(o.title || 'Dialog')}">
    ${o.title ? `<div class="dlg-h"><h2>${esc(o.title)}</h2><button type="button" class="ib close" aria-label="Close">&times;</button></div>` : ''}
    <div class="dlg-b"></div>
    ${o.actions ? `<div class="dlg-f">${o.actions.map((a, i) => `<button type="button" class="btn ${a.kind || ''}" data-i="${i}">${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  const body = wrap.querySelector('.dlg-b');
  if (typeof o.body === 'string') body.innerHTML = o.body; else if (o.body) body.appendChild(o.body);
  const prevFocus = document.activeElement;
  const close = () => { if (!wrap.isConnected) return; wrap.remove(); dialogs.splice(dialogs.indexOf(api), 1); o.onClose && o.onClose(); if (prevFocus && prevFocus.focus) prevFocus.focus(); };
  const api = { el: wrap, body, close };
  wrap.addEventListener('mousedown', e => { if (e.target === wrap) close(); });
  wrap.addEventListener('click', e => {
    if (e.target.closest('.close')) close();
    const b = e.target.closest('.dlg-f [data-i]');
    if (b) { const a = o.actions[+b.dataset.i]; if (!a.fn || a.fn(api) !== false) close(); }
  });
  layer.appendChild(wrap);
  dialogs.push(api);
  setTimeout(() => { const f = wrap.querySelector('[autofocus]') || wrap.querySelector('input,select,textarea,button:not(.close)'); f && f.focus(); }, 30);
  return api;
}
function confirmBox(text, label, fn, kind) {
  dialog({ title: text, body: '', actions: [{ label: 'Cancel' }, { label, kind: kind || 'danger', fn }] });
}
Object.assign(G, { toast, dialog, dialogs, confirmBox });

/* ---------- tag field ---------- */
function tagField(it, onChange) {
  const el = document.createElement('div');
  el.className = 'tags-edit';
  const listId = uid('tl');
  const draw = () => {
    el.innerHTML = (it.tags || []).map((t, i) => `<span class="tag on">${esc(t)}<button type="button" data-rm="${i}" aria-label="Remove tag ${esc(t)}">&times;</button></span>`).join('') +
      `<input type="text" placeholder="${it.tags && it.tags.length ? 'Add tag' : 'Add mood or tag'}" list="${listId}" aria-label="Add a tag"><datalist id="${listId}">${allTags().filter(t => !(it.tags || []).includes(t)).map(t => `<option value="${esc(t)}">`).join('')}</datalist>`;
    const inp = el.querySelector('input');
    inp.addEventListener('keydown', e => {
      if ((e.key === 'Enter' || e.key === ',') && inp.value.trim()) { e.preventDefault(); add(inp.value); }
      if (e.key === 'Backspace' && !inp.value && it.tags.length) { it.tags.pop(); onChange(); draw(); el.querySelector('input').focus(); }
    });
    inp.addEventListener('change', () => { if (inp.value.trim()) add(inp.value); });
  };
  const add = v => {
    v = v.trim().toLowerCase().replace(/,/g, '');
    it.tags = it.tags || [];
    if (v && !it.tags.includes(v)) { it.tags.push(v); onChange(); }
    draw(); el.querySelector('input').focus();
  };
  el.addEventListener('click', e => { const b = e.target.closest('[data-rm]'); if (b) { it.tags.splice(+b.dataset.rm, 1); onChange(); draw(); } });
  draw();
  return el;
}
function ratingHTML(v) {
  return `<span class="rating" role="radiogroup" aria-label="Rating">${[1, 2, 3, 4, 5].map(n => `<button type="button" role="radio" aria-checked="${v === n}" aria-label="${n} of 5" data-rate="${n}" class="${n <= v ? 'on' : ''}"></button>`).join('')}</span>`;
}
G.tagField = tagField; G.ratingHTML = ratingHTML;

/* ---------- tuning pickers ---------- */
function tuningRows(sel, filterNotes) {
  return G.tunings().sort((a, b) => (b.fav ? 1 : 0) - (a.fav ? 1 : 0)).map(t => `
    <button type="button" class="trow${t.id === sel ? ' sel' : ''}" data-tid="${esc(t.id)}">
      <span class="tn">${esc(t.name || tLetters(t.notes))}</span>
      <span class="tl mono">${t.notes.map(m => esc(pcName(m))).join(' ')}</span>
      ${t.fav ? '<span class="tf">Favourite</span>' : ''}
    </button>`).join('');
}
function capoSelect(v, id) {
  return `<select id="${id}" aria-label="Capo">${Array.from({ length: 13 }, (_, i) => `<option value="${i}"${i === (v || 0) ? ' selected' : ''}>${i ? 'Capo ' + i : 'No capo'}</option>`).join('')}</select>`;
}
function pickCurrentTuning() {
  const d = dialog({
    title: 'Current tuning', sheet: true,
    body: `<p class="muted small">New chords, progressions and riffs start in this tuning. Saved material keeps its own tuning.</p>
      <div class="tlist">${tuningRows(LIB.settings.tuningId)}</div>
      <div class="row gap"><label class="fld inline">Capo ${capoSelect(LIB.settings.capo, 'pickCapo')}</label>
      <button type="button" class="btn ghost" id="pickNew">New custom tuning</button>
      <a class="btn ghost" href="#tunings" id="pickManage">Manage tunings</a></div>`
  });
  d.body.addEventListener('click', e => {
    const r = e.target.closest('[data-tid]');
    if (r) { LIB.settings.tuningId = r.dataset.tid; G.saveSettings(); d.close(); G.refreshChrome(); G.route(); toast('Tuning set to ' + tLabel(G.tuningById(r.dataset.tid))); }
    if (e.target.id === 'pickNew') { d.close(); editTuning(null); }
    if (e.target.id === 'pickManage') d.close();
  });
  $('#pickCapo', d.body).onchange = e => { LIB.settings.capo = +e.target.value; G.saveSettings(); G.refreshChrome(); };
}
function editTuning(t, done) {
  const isNew = !t || t.builtin;
  const work = { name: t ? (t.builtin ? t.name + ' (custom)' : t.name) : '', notes: t ? t.notes.slice() : G.current().tuning.notes.slice() };
  const used = t && !t.builtin ? usage(t).total : 0;
  const d = dialog({
    title: isNew ? 'New tuning' : 'Edit tuning',
    body: `<label class="fld">Name<input id="tuName" type="text" value="${esc(work.name)}" placeholder="For example: Drop C# or Ben's open B"></label>
      <div class="tstrings" id="tuStr"></div>
      ${used ? `<p class="note">${used} saved item${used > 1 ? 's use' : ' uses'} this tuning. They keep the notes they were saved with, so editing it here changes only new work.</p>` : ''}`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save tuning', kind: 'primary', fn: () => {
        work.name = $('#tuName').value.trim() || tLetters(work.notes);
        let saved;
        if (isNew) saved = G.save({ id: uid('t'), kind: 'tuning', name: work.name, notes: work.notes.slice(), fav: false }, { now: true });
        else { t.name = work.name; t.notes = work.notes.slice(); saved = G.save(t, { now: true }); }
        toast('Saved tuning ' + saved.name);
        done ? done(saved) : G.route();
      }
    }]
  });
  const drawStr = () => {
    $('#tuStr', d.body).innerHTML = work.notes.map((m, i) => `<div class="tsr"><span class="muted small">String ${6 - i}</span>
      <button type="button" class="ib" data-d="-1" data-i="${i}" aria-label="Lower string ${6 - i}">&minus;</button>
      <span class="tsn mono">${esc(noteName(m))}</span>
      <button type="button" class="ib" data-d="1" data-i="${i}" aria-label="Raise string ${6 - i}">+</button>
      <button type="button" class="lnk" data-play="${i}">Hear</button></div>`).join('');
  };
  drawStr();
  $('#tuStr', d.body).addEventListener('click', e => {
    const b = e.target.closest('[data-d]');
    if (b) { const i = +b.dataset.i; work.notes[i] = clamp(work.notes[i] + +b.dataset.d, 23, 76); drawStr(); G.pluck(work.notes[i]); }
    const p = e.target.closest('[data-play]'); if (p) G.pluck(work.notes[+p.dataset.play]);
  });
}
function usage(t) {
  const k = tKey(t.notes);
  const r = { chord: 0, prog: 0, riff: 0, total: 0 };
  LIB.items.forEach(v => { if (!v.deleted && v.tuning && tKey(v.tuning.notes) === k) { r[v.kind]++; r.total++; } });
  return r;
}
Object.assign(G, { pickCurrentTuning, editTuning, usage, capoSelect });

/* ---------- filters shared by list views ---------- */
const FILT = { chord: { q: '', t: '', tag: '', sort: 'recent' }, prog: { q: '', t: '', tag: '', sort: 'recent' }, riff: { q: '', t: '', tag: '', sort: 'recent' } };
function haystack(it) {
  const parts = [title(it), it.notes, (it.tags || []).join(' '), KIND_WORD[it.kind], it.song, it.key];
  if (it.tuning) parts.push(it.tuning.name, tLetters(it.tuning.notes));
  if (it.kind === 'chord') parts.push(shapeText(it.frets), chordName(sounding(it.frets, it.tuning, it.capo)));
  if (it.kind === 'prog') it.items.forEach(c => parts.push(c.name, shapeText(c.frets)));
  if (it.kind === 'riff' && it.tab && it.tab.notes.length) parts.push('tab');
  if (it.kind === 'riff' && it.audio) parts.push('recording audio');
  if (it.fav) parts.push('favourite favorite');
  if (it.kind === 'prog') parts.push('progression loop prog');
  return parts.filter(Boolean).join(' ').toLowerCase();
}
function matches(it, q) {
  if (!q) return true;
  const h = haystack(it);
  return q.toLowerCase().split(/\s+/).filter(Boolean).every(tok => h.includes(tok));
}
function filtered(kind) {
  const f = FILT[kind];
  let l = G.all(kind).filter(it => matches(it, f.q) && (!f.t || tKey(it.tuning.notes) === f.t) && (!f.tag || (it.tags || []).includes(f.tag)));
  if (f.sort === 'name') l.sort((a, b) => title(a).localeCompare(title(b)));
  else if (f.sort === 'rating') l.sort((a, b) => (b.rating || 0) - (a.rating || 0) || b.updated - a.updated);
  else if (f.sort === 'oldest') l.sort((a, b) => a.created - b.created);
  else l.sort((a, b) => (b.updated || 0) - (a.updated || 0));
  return l;
}
function filterBar(kind) {
  const f = FILT[kind];
  const items = G.all(kind);
  const tset = new Map(); items.forEach(it => tset.set(tKey(it.tuning.notes), it.tuning));
  const tags = {}; items.forEach(it => (it.tags || []).forEach(t => tags[t] = (tags[t] || 0) + 1));
  const topTags = Object.entries(tags).sort((a, b) => b[1] - a[1]).slice(0, 14).map(x => x[0]);
  if (f.tag && !topTags.includes(f.tag)) topTags.push(f.tag);
  return `<div class="filters">
    <input type="search" class="fq" id="fq-${kind}" placeholder="Filter by name, tag, shape or note" value="${esc(f.q)}" aria-label="Filter">
    <select id="ft-${kind}" aria-label="Tuning filter"><option value="">All tunings</option>${[...tset].map(([k, t]) => `<option value="${esc(k)}"${f.t === k ? ' selected' : ''}>${esc(tLabel(t))}</option>`).join('')}</select>
    <select id="fs-${kind}" aria-label="Sort"><option value="recent">Recently edited</option><option value="oldest"${f.sort === 'oldest' ? ' selected' : ''}>Oldest first</option><option value="name"${f.sort === 'name' ? ' selected' : ''}>Name</option><option value="rating"${f.sort === 'rating' ? ' selected' : ''}>Rating</option></select>
    ${topTags.length ? `<div class="chips">${topTags.map(t => `<button type="button" class="tag${f.tag === t ? ' on' : ''}" data-ftag="${esc(t)}" aria-pressed="${f.tag === t}">${esc(t)}</button>`).join('')}</div>` : ''}
  </div>`;
}
function bindFilters(kind, rerender) {
  const f = FILT[kind];
  const q = $('#fq-' + kind);
  if (q) q.addEventListener('input', () => { f.q = q.value; rerender(true); });
  const t = $('#ft-' + kind); if (t) t.onchange = () => { f.t = t.value; rerender(); };
  const s = $('#fs-' + kind); if (s) s.onchange = () => { f.sort = s.value; rerender(); };
  $$('[data-ftag]').forEach(b => b.onclick = () => { f.tag = f.tag === b.dataset.ftag ? '' : b.dataset.ftag; rerender(); });
}
G.FILT = FILT; G.matches = matches;

/* ---------- chord library ---------- */
let compare = null;
function viewChords() {
  const draw = (keepFocus) => {
    const l = filtered('chord');
    const total = G.all('chord').length;
    const grid = l.length ? `<div class="cgrid">${l.map(c => `
      <a class="ctile${compare && compare.has(c.id) ? ' picked' : ''}" href="${href(c)}" data-id="${c.id}">
        ${diagram(c)}
        <span class="ct">${esc(title(c))}</span>
        <span class="cs mono">${esc(shapeText(c.frets))}</span>
        <span class="cm">${c.fav ? 'Favourite · ' : ''}${tuningLine(c)}</span>
      </a>`).join('')}</div>` :
      (total ? `<div class="empty"><p>No chords match these filters.</p><button type="button" class="btn ghost" id="clr">Clear filters</button></div>` :
        `<div class="empty"><p class="lead">Save shapes you like here, with or without a name.</p><p class="muted">Draw one on the diagram, or bring in the chords you kept from the Quiet Citadel rounds.</p><div class="row gap"><a class="btn primary" href="#new-chord">Draw a chord</a><button type="button" class="btn ghost" id="impQC">Import kept DAEAC#E chords</button></div></div>`);
    main().innerHTML = `<div class="page">
      <header class="ph"><div><h1>Chords</h1><p class="muted">${total} saved${l.length !== total ? ', ' + l.length + ' shown' : ''}</p></div>
      <div class="row gap"><button type="button" class="btn ghost${compare ? ' on' : ''}" id="cmpT" aria-pressed="${!!compare}">${compare ? 'Done comparing' : 'Compare'}</button><a class="btn primary" href="#new-chord">New chord</a></div></header>
      ${total ? filterBar('chord') : ''}
      ${compare ? `<div class="cmpbar"><span>${compare.size ? compare.size + ' picked' : 'Pick up to four chords to compare'}</span><button type="button" class="btn primary sm" id="cmpGo"${compare.size < 2 ? ' disabled' : ''}>Compare</button></div>` : ''}
      ${grid}</div>`;
    bindFilters('chord', k => { draw(k); if (k) { const q = $('#fq-chord'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } });
    const clr = $('#clr'); if (clr) clr.onclick = () => { Object.assign(FILT.chord, { q: '', t: '', tag: '' }); draw(); };
    const imp = $('#impQC'); if (imp) imp.onclick = () => G.importDialog();
    $('#cmpT').onclick = () => { compare = compare ? null : new Set(); draw(); };
    const go = $('#cmpGo'); if (go) go.onclick = () => compareDialog([...compare].map(G.get));
    $$('.ctile').forEach(a => a.addEventListener('click', e => {
      if (!compare) return;
      e.preventDefault();
      const id = a.dataset.id;
      if (compare.has(id)) compare.delete(id); else if (compare.size < 4) compare.add(id);
      draw();
    }));
  };
  draw();
}
function compareDialog(list) {
  const sets = list.map(c => sounding(c.frets, c.tuning, c.capo));
  const pcsets = sets.map(s => new Set(s.filter(m => m != null).map(G.pc)));
  const common = [...pcsets[0]].filter(p => pcsets.every(s => s.has(p)));
  const body = `<div class="cmp" style="--n:${list.length}">${list.map((c, i) => `
    <div class="cmpc"><div class="cmpd">${diagram(c, { big: true, tuning: c.tuning })}</div>
      <h3>${esc(title(c))}</h3><p class="mono small">${esc(shapeText(c.frets))}</p>
      <p class="small">${sets[i].filter(m => m != null).map(m => `<span class="${common.includes(G.pc(m)) ? 'cmn' : ''}">${esc(noteName(m))}</span>`).join(' ')}</p>
      <p class="small muted">${esc(chordName(sets[i]))}</p>
      <button type="button" class="btn ghost sm" data-pl="${i}">Play</button></div>`).join('')}</div>
    <p class="small muted">${common.length ? 'Shared notes (in green): ' + common.map(pcName).join(', ') + '.' : 'These chords share no notes.'} Moving between them, ${moveText(sets)}.</p>
    <button type="button" class="btn ghost" id="cmpAll">Play them in order</button>`;
  const d = dialog({ title: 'Compare chords', wide: true, body });
  d.body.addEventListener('click', e => {
    const b = e.target.closest('[data-pl]'); if (b) G.strum(sets[+b.dataset.pl]);
    if (e.target.id === 'cmpAll') { const c = G.actx(); sets.forEach((s, i) => G.strum(s, c.currentTime + 0.05 + i * 1.3)); }
  });
}
function moveText(sets) {
  let still = 0;
  for (let i = 0; i < 6; i++) if (sets.every(s => s[i] != null && s[i] === sets[0][i])) still++;
  return still ? still + ' string' + (still > 1 ? 's stay' : ' stays') + ' on the same note' : 'every string changes note';
}

/* chord detail / editor view */
function viewChord(id, isNew) {
  let ch = isNew ? newChord() : G.get(id);
  if (!ch) return notFound();
  let saved = !isNew;
  main().innerHTML = `<div class="page editor">
    <div class="crumb"><a href="#chords">Chords</a></div>
    <div class="ced">
      <div class="ced-l"><div id="cedit"></div></div>
      <div class="ced-r">
        <input class="tname" id="cName" type="text" value="${esc(ch.name)}" placeholder="${esc(chordName(sounding(ch.frets, ch.tuning, ch.capo)) || 'Name this chord')}" aria-label="Chord name">
        <div class="row gap wrap">
          <button type="button" class="btn primary" id="cPlay">Strum</button>
          <button type="button" class="btn ghost" id="cArp">Pick each string</button>
          <button type="button" class="btn ghost" id="cUndo" title="Undo (Ctrl+Z)">Undo</button>
          <button type="button" class="btn ghost" id="cRedo" title="Redo (Ctrl+Shift+Z)">Redo</button>
        </div>
        <div class="fields">
          <label class="fld">Shape, string 6 to 1<input id="cShape" class="mono" type="text" value="${esc(shapeText(ch.frets))}" autocomplete="off" spellcheck="false"></label>
          <label class="fld">Tuning<select id="cTun">${G.tunings().map(t => `<option value="${esc(t.id)}"${tKey(t.notes) === tKey(ch.tuning.notes) ? ' selected' : ''}>${esc(tLabel(t))}</option>`).join('')}${G.tunings().some(t => tKey(t.notes) === tKey(ch.tuning.notes)) ? '' : `<option value="__own" selected>${esc(tLabel(ch.tuning))}</option>`}</select></label>
          <label class="fld">Capo${capoSelect(ch.capo, 'cCapo')}</label>
        </div>
        <div class="fld"><span>Mood and tags</span><div id="cTags"></div></div>
        <label class="fld">Notes<textarea id="cNotes" rows="3" placeholder="Where it came from, what it reminds you of, what to try next">${esc(ch.notes)}</textarea></label>
        <div class="row gap wrap meta"><span>Rating ${ratingHTML(ch.rating)}</span>
          <button type="button" class="lnk" id="cFav" aria-pressed="${!!ch.fav}">${ch.fav ? 'Favourite' : 'Mark as favourite'}</button></div>
        <div class="row gap wrap acts">
          <button type="button" class="btn ghost sm" id="cToProg">Add to a progression</button>
          <button type="button" class="btn ghost sm" id="cToCol">Add to a collection</button>
          <button type="button" class="btn ghost sm" id="cDup">Duplicate</button>
          <button type="button" class="btn ghost sm" id="cCopy">Copy as text</button>
          <button type="button" class="btn ghost sm danger" id="cDel">${saved ? 'Delete' : 'Discard'}</button>
        </div>
        <p class="small muted" id="cDates">${saved ? 'Created ' + fmtDate(ch.created) + ', edited ' + fmtDate(ch.updated) : 'Not saved yet. It saves on your first change.'}</p>
        <div id="cRel"></div>
      </div>
    </div></div>`;
  const persist = () => {
    if (!saved) { saved = true; G.save(ch, { quiet: true }); history.replaceState(null, '', href(ch)); $('#cDel').textContent = 'Delete'; }
    else G.save(ch, { quiet: true });
    $('#cDates').textContent = 'Created ' + fmtDate(ch.created) + ', edited just now';
    $('#cName').placeholder = chordName(sounding(ch.frets, ch.tuning, ch.capo)) || 'Name this chord';
  };
  const ed = G.chordEditor($('#cedit'), ch, () => ch.tuning, () => { $('#cShape').value = shapeText(ch.frets); persist(); related(); });
  G.keyTarget = { undo: () => ed.undo(), redo: () => ed.redo() };
  $('#cUndo').onclick = () => ed.undo();
  $('#cRedo').onclick = () => ed.redo();
  $('#cName').oninput = e => { ch.name = e.target.value; persist(); };
  $('#cShape').onchange = e => { const f = parseShape(e.target.value); if (f) ed.setShape(f); else { toast('Write six values from string 6 to 1, such as x02210 or 7 x 9 0 0 0'); e.target.value = shapeText(ch.frets); } };
  $('#cTun').onchange = e => { if (e.target.value === '__own') return; ch.tuning = snapTuning(G.tuningById(e.target.value)); ed.render(); persist(); toast('Tuning changed for this chord. The shape stays, so its notes changed.'); };
  $('#cCapo').onchange = e => { ch.capo = +e.target.value; ed.render(); persist(); };
  $('#cTags').appendChild(tagField(ch, persist));
  $('#cNotes').oninput = e => { ch.notes = e.target.value; persist(); };
  const rate = e => { const b = e.target.closest('[data-rate]'); if (!b) return; ch.rating = ch.rating === +b.dataset.rate ? 0 : +b.dataset.rate; $('.rating').outerHTML = ratingHTML(ch.rating); persist(); $('.rating').onclick = rate; };
  $('.rating').onclick = rate;
  $('#cFav').onclick = e => { ch.fav = !ch.fav; e.target.textContent = ch.fav ? 'Favourite' : 'Mark as favourite'; e.target.setAttribute('aria-pressed', ch.fav); persist(); };
  $('#cPlay').onclick = () => G.strum(sounding(ch.frets, ch.tuning, ch.capo));
  $('#cArp').onclick = () => { const c = G.actx(); sounding(ch.frets, ch.tuning, ch.capo).filter(m => m != null).forEach((m, i) => G.pluck(m, c.currentTime + 0.05 + i * 0.32, 0.5, 2)); };
  $('#cDup').onclick = () => { persist(); const n = clone(ch); n.id = uid('c'); n.name = (ch.name || title(ch)) + ' (copy)'; n.created = n.updated = Date.now(); G.save(n, { now: true }); location.hash = href(n); toast('Duplicated'); };
  $('#cCopy').onclick = () => copyText(chordText(ch));
  $('#cDel').onclick = () => {
    if (!saved) { location.hash = 'chords'; return; }
    G.trash(ch); location.hash = 'chords';
    toast('Moved "' + title(ch) + '" to recently deleted', { label: 'Undo', fn: () => { G.restore(ch); location.hash = href(ch); } });
  };
  $('#cToCol').onclick = () => { persist(); addToCollection(ch); };
  $('#cToProg').onclick = () => { persist(); addChordToProg(ch); };
  function related() {
    const k = tKey(ch.tuning.notes), sh = shapeText(ch.frets);
    const inProgs = G.all('prog').filter(p => tKey(p.tuning.notes) === k && p.capo === ch.capo && p.items.some(i => shapeText(i.frets) === sh));
    const me = new Set(sounding(ch.frets, ch.tuning, ch.capo).filter(m => m != null).map(G.pc));
    const sim = G.all('chord').filter(o => o.id !== ch.id).map(o => {
      const s = new Set(sounding(o.frets, o.tuning, o.capo).filter(m => m != null).map(G.pc));
      const inter = [...s].filter(p => me.has(p)).length, uni = new Set([...s, ...me]).size;
      return { o, j: uni ? inter / uni : 0 };
    }).filter(x => x.j >= 0.6).sort((a, b) => b.j - a.j).slice(0, 6);
    $('#cRel').innerHTML = (inProgs.length ? `<h3 class="sh">Used in</h3><ul class="plain">${inProgs.map(p => `<li><a href="${href(p)}">${esc(title(p))}</a></li>`).join('')}</ul>` : '') +
      (sim.length ? `<h3 class="sh">Shares most of its notes with</h3><div class="minis">${sim.map(x => `<a class="mini" href="${href(x.o)}">${diagram(x.o)}<span>${esc(title(x.o))}</span></a>`).join('')}</div>` : '');
  }
  if (saved) related();
}
function chordText(ch) {
  const snd = sounding(ch.frets, ch.tuning, ch.capo);
  return `${title(ch)}\n${shapeText(ch.frets)}  (string 6 to 1, ${tLabel(ch.tuning)}${ch.capo ? ', capo ' + ch.capo + ', frets counted from the capo' : ''})\nSounding notes: ${snd.filter(m => m != null).map(noteName).join(' ')}${ch.notes ? '\n' + ch.notes : ''}`;
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Copied'); }
  catch (e) {
    const d = dialog({ title: 'Copy this text', body: `<textarea class="mono" rows="12" readonly>${esc(t)}</textarea>` });
    const ta = d.body.querySelector('textarea'); ta.focus(); ta.select();
  }
}
async function download(name, text, mime) {
  const dl = await (window.claude && window.claude.use ? window.claude.use('downloads') : null);
  if (dl) {
    try { await dl.save({ filename: name, data: text }); toast('Saved ' + name); return; }
    catch (e) { if (e && /cancel|declin|denied/i.test(e.code || e.message || '')) return; console.warn(e); }
  }
  if (G.STANDALONE) {
    const url = URL.createObjectURL(new Blob([text], { type: mime || 'text/plain' }));
    const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); toast('Saved ' + name); return;
  }
  copyText(text);
}
Object.assign(G, { copyText, download, chordText });

/* ---------- collections ---------- */
function addToCollection(it) {
  const cols = G.all('col');
  const d = dialog({
    title: 'Add to collection',
    body: `${cols.length ? `<div class="checks">${cols.map(c => `<label class="chk"><input type="checkbox" data-col="${c.id}"${c.items.includes(it.id) ? ' checked' : ''}> ${esc(c.name)} <span class="muted small">${c.items.length}</span></label>`).join('')}</div>` : '<p class="muted">No collections yet.</p>'}
      <div class="row gap"><input type="text" id="newCol" placeholder="New collection name" aria-label="New collection name"><button type="button" class="btn ghost" id="mkCol">Create</button></div>`,
    actions: [{ label: 'Done', kind: 'primary' }]
  });
  d.body.addEventListener('change', e => {
    const c = G.get(e.target.dataset.col); if (!c) return;
    if (e.target.checked) { if (!c.items.includes(it.id)) c.items.push(it.id); } else c.items = c.items.filter(x => x !== it.id);
    G.save(c);
  });
  $('#mkCol', d.body).onclick = () => {
    const n = $('#newCol', d.body).value.trim(); if (!n) return;
    G.save({ id: uid('l'), kind: 'col', name: n, desc: '', items: [it.id] }, { now: true });
    d.close(); toast('Added to ' + n);
  };
}
function addChordToProg(ch) {
  const ps = G.all('prog').filter(p => tKey(p.tuning.notes) === tKey(ch.tuning.notes)).sort((a, b) => b.updated - a.updated);
  const d = dialog({
    title: 'Add to a progression',
    body: `<button type="button" class="trow" data-new="1"><span class="tn">New progression with this chord</span></button>
      ${ps.map(p => `<button type="button" class="trow" data-p="${p.id}"><span class="tn">${esc(title(p))}</span><span class="tl">${p.items.length} chords</span></button>`).join('')}
      ${ps.length ? '' : '<p class="muted small">No progressions in this tuning yet.</p>'}`
  });
  d.body.addEventListener('click', e => {
    const b = e.target.closest('[data-p],[data-new]'); if (!b) return;
    let p;
    if (b.dataset.new) p = newProg({ tuning: clone(ch.tuning), capo: ch.capo });
    else p = G.get(b.dataset.p);
    p.items.push(progItem(ch)); G.save(p, { now: true }); d.close();
    location.hash = href(p);
  });
}
function viewCollections() {
  const cols = G.all('col').sort((a, b) => b.updated - a.updated);
  const favs = [...LIB.items.values()].filter(v => v.fav && !v.deleted && v.kind !== 'tuning');
  const del = [...LIB.items.values()].filter(v => v.deleted).sort((a, b) => b.deleted - a.deleted);
  main().innerHTML = `<div class="page">
    <header class="ph"><div><h1>Collections</h1><p class="muted">Group ideas any way you like: a song in progress, a set, a mood.</p></div>
    <button type="button" class="btn primary" id="colNew">New collection</button></header>
    <section class="sec"><h2 class="sh">Favourites</h2>${favs.length ? itemList(favs) : '<p class="muted">Mark anything as a favourite and it shows up here.</p>'}</section>
    <section class="sec"><h2 class="sh">Your collections</h2>${cols.length ? `<div class="colgrid">${cols.map(c => {
      const its = c.items.map(G.get).filter(x => x && !x.deleted);
      return `<a class="colc" href="${href(c)}"><span class="ct">${esc(c.name)}</span><span class="muted small">${its.length} item${its.length === 1 ? '' : 's'}${c.desc ? ' · ' + esc(c.desc) : ''}</span>
        <span class="colprev">${its.filter(x => x.kind === 'chord').slice(0, 4).map(x => diagram(x)).join('')}</span></a>`;
    }).join('')}</div>` : '<p class="muted">None yet.</p>'}</section>
    <section class="sec"><h2 class="sh">Recently deleted</h2>${del.length ? `<ul class="rows">${del.map(v => `<li class="rowi"><span><b>${esc(title(v))}</b> <span class="muted small">${KIND_WORD[v.kind] || 'Tuning'}, deleted ${fmtDate(v.deleted)}</span></span>
      <span class="row gap"><button type="button" class="btn ghost sm" data-restore="${v.id}">Restore</button><button type="button" class="btn ghost sm danger" data-purge="${v.id}">Delete for good</button></span></li>`).join('')}</ul>` : '<p class="muted">Nothing here. Deleted items wait here until you remove them for good.</p>'}</section>
  </div>`;
  $('#colNew').onclick = () => {
    const d = dialog({ title: 'New collection', body: `<label class="fld">Name<input id="ncn" type="text" autofocus></label><label class="fld">Description<input id="ncd" type="text" placeholder="Optional"></label>`, actions: [{ label: 'Cancel' }, { label: 'Create', kind: 'primary', fn: () => { const n = $('#ncn').value.trim(); if (!n) return false; const c = G.save({ id: uid('l'), kind: 'col', name: n, desc: $('#ncd').value.trim(), items: [] }, { now: true }); location.hash = href(c); } }] });
  };
  main().onclick = e => {
    const r = e.target.closest('[data-restore]'); if (r) { G.restore(G.get(r.dataset.restore)); toast('Restored'); viewCollections(); }
    const p = e.target.closest('[data-purge]');
    if (p) { const it = G.get(p.dataset.purge); confirmBox('Delete "' + title(it) + '" for good?' + (it.audio ? ' Its recording is removed too.' : ''), 'Delete for good', () => { G.destroy(it); setTimeout(viewCollections, 50); }); }
  };
}
function viewCollection(id) {
  const c = G.get(id); if (!c || c.kind !== 'col') return notFound();
  const its = c.items.map(G.get).filter(x => x && !x.deleted);
  main().innerHTML = `<div class="page">
    <div class="crumb"><a href="#collections">Collections</a></div>
    <input class="tname" id="colName" value="${esc(c.name)}" aria-label="Collection name">
    <input class="sub" id="colDesc" value="${esc(c.desc || '')}" placeholder="Add a description" aria-label="Description">
    ${its.length ? itemList(its, true) : '<div class="empty"><p>Empty for now. Open any chord, progression or riff and choose Add to a collection.</p></div>'}
    <div class="row gap acts"><button type="button" class="btn ghost sm danger" id="colDel">Delete collection</button></div></div>`;
  $('#colName').oninput = e => { c.name = e.target.value; G.save(c, { quiet: true }); };
  $('#colDesc').oninput = e => { c.desc = e.target.value; G.save(c, { quiet: true }); };
  $('#colDel').onclick = () => confirmBox('Delete this collection? The items in it stay in your library.', 'Delete collection', () => { G.trash(c); location.hash = 'collections'; });
  main().onclick = e => { const b = e.target.closest('[data-unc]'); if (b) { e.preventDefault(); c.items = c.items.filter(x => x !== b.dataset.unc); G.save(c, { now: true }); viewCollection(id); } };
}
function itemList(list, removable) {
  return `<ul class="rows">${list.map(v => `<li><a class="rowi" href="${href(v)}">
    <span class="rk">${KIND_WORD[v.kind]}</span>
    <span class="rt"><b>${esc(title(v))}</b><span class="muted small">${v.tuning ? tuningLine(v) + ' · ' : ''}${fmtDate(v.updated)}</span></span>
    <span class="rp">${v.kind === 'chord' ? diagram(v) : v.kind === 'prog' ? v.items.slice(0, 4).map(i => diagram(Object.assign({}, i, { capo: v.capo }))).join('') : v.kind === 'riff' ? G.peaksSVG(v) : ''}</span>
    ${removable ? `<button type="button" class="lnk" data-unc="${v.id}">Remove</button>` : ''}</a></li>`).join('')}</ul>`;
}
G.itemList = itemList;

/* ---------- tunings ---------- */
let tunSel = null;
function viewTunings() {
  const list = G.tunings();
  if (!tunSel || !list.some(t => t.id === tunSel)) tunSel = LIB.settings.tuningId;
  const t = G.tuningById(tunSel);
  const u = usage(t);
  const cur = LIB.settings.tuningId === t.id;
  const k = tKey(t.notes);
  const items = [...LIB.items.values()].filter(v => !v.deleted && v.tuning && tKey(v.tuning.notes) === k && v.kind !== 'tuning').sort((a, b) => b.updated - a.updated);
  main().innerHTML = `<div class="page">
    <header class="ph"><div><h1>Tunings</h1><p class="muted">Every chord, progression and riff keeps the tuning it was made in.</p></div>
    <button type="button" class="btn primary" id="tuNew">New tuning</button></header>
    <div class="tun">
      <div class="tun-l">${list.map(x => { const uu = usage(x); return `<button type="button" class="trow${x.id === t.id ? ' sel' : ''}" data-tsel="${esc(x.id)}">
        <span class="tn">${esc(x.name)}${LIB.settings.tuningId === x.id ? ' <span class="curdot">current</span>' : ''}</span>
        <span class="tl mono">${x.notes.map(m => esc(pcName(m))).join(' ')}</span>
        <span class="tc small muted">${uu.total ? uu.total + ' item' + (uu.total > 1 ? 's' : '') : ''}</span></button>`; }).join('')}</div>
      <div class="tun-r">
        <h2 class="big">${esc(t.name)}</h2>
        <p class="mono strs">${t.notes.map(m => `<button type="button" class="sbtn" data-hear="${m}" aria-label="Hear ${esc(noteName(m))}">${esc(noteName(m))}</button>`).join('')}</p>
        <div class="row gap wrap">
          ${cur ? '<span class="pill">Current tuning</span>' : '<button type="button" class="btn primary sm" id="tuUse">Use as current</button>'}
          <button type="button" class="btn ghost sm" id="tuFav">${t.fav ? 'Remove from favourites' : 'Add to favourites'}</button>
          <button type="button" class="btn ghost sm" id="tuEdit">${t.builtin ? 'Copy as custom tuning' : 'Edit'}</button>
          ${t.builtin ? '' : '<button type="button" class="btn ghost sm danger" id="tuDel">Delete</button>'}
        </div>
        <div class="scroll fbw">${G.fretboard(t, cur ? LIB.settings.capo : 0, { all: true, frets: 12 })}</div>
        <p class="small muted">${u.chord} chord${u.chord === 1 ? '' : 's'}, ${u.prog} progression${u.prog === 1 ? '' : 's'}, ${u.riff} riff${u.riff === 1 ? '' : 's'} in this tuning.</p>
        ${items.length ? itemList(items.slice(0, 40)) : ''}
      </div></div></div>`;
  main().onclick = e => {
    const s = e.target.closest('[data-tsel]'); if (s) { tunSel = s.dataset.tsel; viewTunings(); return; }
    const h = e.target.closest('[data-hear]'); if (h) G.pluck(+h.dataset.hear);
  };
  $('#tuNew').onclick = () => editTuning(null);
  const use = $('#tuUse'); if (use) use.onclick = () => { LIB.settings.tuningId = t.id; G.saveSettings(); G.refreshChrome(); viewTunings(); };
  $('#tuFav').onclick = () => {
    if (t.builtin) { const f = new Set(LIB.settings.favTunings || []); f.has(t.id) ? f.delete(t.id) : f.add(t.id); LIB.settings.favTunings = [...f]; G.saveSettings(); }
    else { const real = G.get(t.id); real.fav = !real.fav; G.save(real); }
    viewTunings();
  };
  $('#tuEdit').onclick = () => editTuning(t.builtin ? t : G.get(t.id), s => { tunSel = s.id; viewTunings(); });
  const del = $('#tuDel'); if (del) del.onclick = () => confirmBox('Delete the tuning "' + t.name + '"? ' + (u.total ? 'Its ' + u.total + ' items keep their notes and stay in your library.' : ''), 'Delete tuning', () => {
    G.trash(G.get(t.id)); if (LIB.settings.tuningId === t.id) { LIB.settings.tuningId = 't-std'; G.saveSettings(); G.refreshChrome(); } tunSel = null; viewTunings();
  });
}

/* ---------- tools ---------- */
const metro = { bpm: 80, beats: 4, on: false, sched: null, beat: 0 };
let taps = [];
function viewTools() {
  const { tuning, capo } = G.current();
  main().innerHTML = `<div class="page">
    <header class="ph"><div><h1>Tools</h1></div></header>
    <div class="tools">
      <section class="tool" id="metro"><h2 class="sh">Metronome</h2>
        <div class="bpm"><button type="button" class="ib lg" data-b="-1" aria-label="Slower">&minus;</button><span class="bpmn" id="mBpm">${metro.bpm}</span><button type="button" class="ib lg" data-b="1" aria-label="Faster">+</button></div>
        <input type="range" id="mR" min="30" max="240" value="${metro.bpm}" aria-label="Tempo">
        <div class="beats" id="mBeats">${Array.from({ length: metro.beats }, (_, i) => `<span class="bt${i === 0 ? ' acc' : ''}"></span>`).join('')}</div>
        <div class="row gap wrap"><button type="button" class="btn primary" id="mGo">${metro.on ? 'Stop' : 'Start'}</button>
          <button type="button" class="btn ghost" id="mTap">Tap tempo</button>
          <label class="fld inline">Beats<select id="mBe">${[2, 3, 4, 5, 6, 7, 12].map(n => `<option${n === metro.beats ? ' selected' : ''}>${n}</option>`).join('')}</select></label></div>
        <p class="small muted">Space starts and stops it while this page is open.</p>
      </section>
      <section class="tool" id="tunerS"><h2 class="sh">Tuner</h2>
        <div class="tuner" id="tuner"><div class="tnote" id="tNote">&nbsp;</div><div class="tmeter"><span class="tneedle" id="tNeedle"></span><span class="tzero"></span></div><div class="small muted" id="tCents">Listening needs microphone access.</div></div>
        <button type="button" class="btn ghost" id="tStart">Start listening</button>
        <h3 class="sh sm">Reference notes, ${esc(tLabel(tuning))}${capo ? ', capo ' + capo : ''}</h3>
        <div class="refs">${tuning.notes.map((m, i) => `<button type="button" class="sbtn" data-ref="${m + capo}"><span class="small muted">${6 - i}</span> ${esc(noteName(m + capo))}</button>`).join('')}</div>
        <p class="small muted">Tap a string to hear its target pitch, then match it by ear.</p>
      </section>
      <section class="tool wide"><h2 class="sh">Fretboard</h2>
        <div class="row gap wrap"><label class="fld inline">Key<select id="fbRoot">${G.NAMES.map((n, i) => `<option value="${i}"${i === 11 ? ' selected' : ''}>${n}</option>`).join('')}</select></label>
        <label class="fld inline">Scale<select id="fbScale">${Object.keys(SCALES).map(s => `<option>${s}</option>`).join('')}</select></label></div>
        <div class="scroll fbw" id="fbOut"></div>
        <p class="small muted">${esc(tLabel(tuning))}${capo ? ', capo ' + capo + ' (frets counted from the capo)' : ''}. The root is filled.</p>
      </section>
    </div></div>`;
  const setBpm = v => { metro.bpm = clamp(Math.round(v), 30, 240); $('#mBpm').textContent = metro.bpm; $('#mR').value = metro.bpm; };
  $('#metro').addEventListener('click', e => { const b = e.target.closest('[data-b]'); if (b) setBpm(metro.bpm + +b.dataset.b); });
  $('#mR').oninput = e => setBpm(+e.target.value);
  $('#mBe').onchange = e => { metro.beats = +e.target.value; viewTools(); };
  $('#mGo').onclick = toggleMetro;
  $('#mTap').onclick = () => { const n = performance.now(); taps = taps.filter(t => n - t < 2500); taps.push(n); if (taps.length > 1) { const iv = (taps[taps.length - 1] - taps[0]) / (taps.length - 1); setBpm(60000 / iv); } };
  $('#tStart').onclick = startTuner;
  $('.refs').onclick = e => { const b = e.target.closest('[data-ref]'); if (b) G.pluck(+b.dataset.ref, null, 0.6, 3); };
  const fb = () => { const r = +$('#fbRoot').value; const sc = SCALES[$('#fbScale').value]; $('#fbOut').innerHTML = G.fretboard(tuning, capo, { highlight: new Set(sc.map(x => (x + r) % 12)), root: r, frets: 15 }); };
  $('#fbRoot').onchange = fb; $('#fbScale').onchange = fb; fb();
  G.keyTarget = { space: toggleMetro };
}
const SCALES = { 'Major': [0, 2, 4, 5, 7, 9, 11], 'Natural minor': [0, 2, 3, 5, 7, 8, 10], 'Major pentatonic': [0, 2, 4, 7, 9], 'Minor pentatonic': [0, 3, 5, 7, 10], 'Dorian': [0, 2, 3, 5, 7, 9, 10], 'Mixolydian': [0, 2, 4, 5, 7, 9, 10], 'Lydian': [0, 2, 4, 6, 7, 9, 11], 'Chord tones only (major triad)': [0, 4, 7] };
function toggleMetro() {
  if (metro.on) { metro.sched && metro.sched.stop(); metro.on = false; }
  else {
    metro.beat = 0;
    metro.sched = G.makeScheduler((step, when) => {
      const b = step % metro.beats; G.click(when, b === 0);
      const delay = Math.max(0, (when - G.actx().currentTime) * 1000);
      setTimeout(() => $$('#mBeats .bt').forEach((el, i) => el.classList.toggle('now', i === b)), delay);
      return 60 / metro.bpm;
    });
    metro.on = metro.sched.start(() => 60 / metro.bpm);
  }
  const b = $('#mGo'); if (b) b.textContent = metro.on ? 'Stop' : 'Start';
}
let tunerStream = null;
async function startTuner() {
  const out = $('#tCents');
  if (tunerStream) { tunerStream.getTracks().forEach(t => t.stop()); tunerStream = null; $('#tStart').textContent = 'Start listening'; out.textContent = 'Stopped.'; return; }
  try {
    tunerStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
  } catch (e) {
    out.textContent = 'This window did not allow the microphone, so the tuner cannot listen here. The reference notes below still work.';
    return;
  }
  $('#tStart').textContent = 'Stop listening';
  const c = G.actx(), src = c.createMediaStreamSource(tunerStream), an = c.createAnalyser();
  an.fftSize = 4096; src.connect(an);
  const buf = new Float32Array(an.fftSize);
  const loop = () => {
    if (!tunerStream || !$('#tNote')) { if (tunerStream) { tunerStream.getTracks().forEach(t => t.stop()); tunerStream = null; } return; }
    an.getFloatTimeDomainData(buf);
    const f = G.detectPitch(buf, c.sampleRate);
    if (f) {
      const m = 69 + 12 * Math.log2(f / 440), n = Math.round(m), cents = Math.round((m - n) * 100);
      $('#tNote').textContent = noteName(n);
      $('#tNeedle').style.left = (50 + cents) + '%';
      $('#tCents').textContent = (cents > 0 ? '+' : '') + cents + ' cents' + (Math.abs(cents) <= 3 ? ', in tune' : '');
      $('#tuner').classList.toggle('ok', Math.abs(cents) <= 3);
    }
    requestAnimationFrame(loop);
  };
  loop();
}
/* autocorrelation pitch detection with parabolic interpolation */
G.detectPitch = function (buf, sr) {
  const n = buf.length; let rms = 0;
  for (let i = 0; i < n; i++) rms += buf[i] * buf[i];
  if (Math.sqrt(rms / n) < 0.01) return null;
  const minL = Math.floor(sr / 1000), maxL = Math.floor(sr / 60);
  let best = -1, bestL = -1; const corr = new Float32Array(maxL + 2);
  for (let l = minL; l <= maxL; l++) { let s = 0; for (let i = 0; i < n - l; i++) s += buf[i] * buf[i + l]; corr[l] = s; }
  for (let l = minL + 1; l < maxL; l++) if (corr[l] > corr[l - 1] && corr[l] >= corr[l + 1] && corr[l] > best) { best = corr[l]; bestL = l; }
  if (bestL < 0) return null;
  for (let l = minL + 1; l < maxL; l++) if (corr[l] > corr[l - 1] && corr[l] >= corr[l + 1] && corr[l] > best * 0.9) { bestL = l; break; }
  const a = corr[bestL - 1], b = corr[bestL], cc = corr[bestL + 1];
  const sh = (a - cc) / (2 * (a - 2 * b + cc) || 1);
  return sr / (bestL + sh);
};

/* ---------- home ---------- */
function viewHome() {
  const live = [...LIB.items.values()].filter(v => !v.deleted && v.kind !== 'tuning' && v.kind !== 'col');
  if (!live.length && !LIB.settings.onboarded) return G.onboarding();
  const recent = live.slice().sort((a, b) => b.updated - a.updated);
  const last = recent[0];
  const { tuning, capo } = G.current();
  const k = tKey(tuning.notes);
  const inT = { chord: 0, prog: 0, riff: 0 }; live.forEach(v => { if (tKey(v.tuning.notes) === k) inT[v.kind]++; });
  main().innerHTML = `<div class="page home">
    <section class="capture" aria-label="Start something">
      <a class="cap" href="#new-chord"><span class="capt">Chord</span><span class="caps">Draw a shape</span><span class="capk">C</span></a>
      <a class="cap" href="#new-prog"><span class="capt">Progression</span><span class="caps">Build a loop</span><span class="capk">P</span></a>
      <a class="cap" href="#new-riff"><span class="capt">Riff</span><span class="caps">Record or import audio</span><span class="capk">R</span></a>
      <a class="cap" href="#new-tab"><span class="capt">Tab</span><span class="caps">Write notes by hand</span><span class="capk">T</span></a>
    </section>
    ${last ? `<section class="sec"><h2 class="sh">Pick up where you left off</h2>${bigCard(last)}</section>` : `<section class="sec empty"><p class="lead">Your library is empty.</p><p class="muted">Start with any of the four above, or import the chords you kept from the Quiet Citadel rounds.</p><button type="button" class="btn ghost" id="impQC2">Import Quiet Citadel chords</button></section>`}
    <div class="homecols">
      <section class="sec"><h2 class="sh">Recently edited</h2>${recent.length > 1 ? itemList(recent.slice(1, 8)) : '<p class="muted">Things you edit show up here.</p>'}</section>
      <section class="sec"><h2 class="sh">In ${esc(tLabel(tuning))}${capo ? ', capo ' + capo : ''}</h2>
        <ul class="counts"><li><a href="#chords" data-tfilt="chord"><b>${inT.chord}</b> chords</a></li><li><a href="#progressions" data-tfilt="prog"><b>${inT.prog}</b> progressions</a></li><li><a href="#riffs" data-tfilt="riff"><b>${inT.riff}</b> riffs</a></li></ul>
        <h2 class="sh">From the archive</h2><div id="arch"></div></section>
    </div></div>`;
  const imp = $('#impQC2'); if (imp) imp.onclick = () => G.importDialog();
  $$('[data-tfilt]').forEach(a => a.onclick = () => { FILT[a.dataset.tfilt].t = k; });
  const arch = () => {
    const pool = live.filter(v => v !== last);
    const r = pool[Math.floor(Math.random() * pool.length)];
    $('#arch').innerHTML = r ? `${bigCard(r, true)}<button type="button" class="lnk" id="archN">Show another</button>` : '<p class="muted">Once you have saved a few ideas, one of them turns up here at random.</p>';
    const n = $('#archN'); if (n) n.onclick = arch;
  };
  arch();
  bindCardPlay();
}
function bigCard(v, small) {
  let pic = '';
  if (v.kind === 'chord') pic = `<div class="bc-d">${diagram(v)}</div>`;
  if (v.kind === 'prog') pic = `<div class="bc-strip">${v.items.slice(0, small ? 4 : 8).map(i => `<div class="bc-i">${diagram(Object.assign({}, i, { capo: v.capo }))}<span>${esc(chordTitle(i, v.tuning, v.capo))}</span></div>`).join('') || '<span class="muted">No chords yet</span>'}</div>`;
  if (v.kind === 'riff') pic = `<div class="bc-w">${G.peaksSVG(v, true)}</div>`;
  return `<div class="bigcard${small ? ' small' : ''}">
    <a class="bc-h" href="${href(v)}"><span class="rk">${KIND_WORD[v.kind]}</span><b>${esc(title(v))}</b><span class="muted small">${tuningLine(v)} · ${fmtDate(v.updated)}</span></a>
    ${pic}
    <div class="row gap"><a class="btn ghost sm" href="${href(v)}">Open</a>${v.kind !== 'riff' ? `<button type="button" class="btn ghost sm" data-cplay="${v.id}">Play</button>` : ''}</div></div>`;
}
function bindCardPlay() {
  main().onclick = e => {
    const b = e.target.closest('[data-cplay]'); if (!b) return;
    const v = G.get(b.dataset.cplay);
    if (v.kind === 'chord') G.strum(sounding(v.frets, v.tuning, v.capo));
    if (v.kind === 'prog') G.playProg(v, null, true);
  };
}
Object.assign(G, { viewHome, viewChords, viewChord, viewCollections, viewCollection, viewTunings, viewTools, bigCard, bindCardPlay, addToCollection, notFound, filterBar, bindFilters, filtered, KIND_WORD, tuningLine, haystack });
function notFound() { main().innerHTML = `<div class="page"><div class="empty"><p class="lead">That item is not in your library.</p><p class="muted">It may have been deleted. Check Recently deleted in Collections.</p><a class="btn ghost" href="#home">Go home</a></div></div>`; }
}
