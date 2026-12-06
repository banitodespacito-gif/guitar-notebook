/* Guitar notebook: chord diagrams, chord editor, fretboard */
{
const G = window.G;
const { esc, noteName, pcName, sounding, chordName, autoFingers, shapeText, parseShape, clamp } = G;

function windowStart(frets, pos) {
  if (pos) return pos;
  const fr = frets.filter(f => f != null && f > 0);
  if (!fr.length) return 1;
  const max = Math.max(...fr), min = Math.min(...fr);
  return max <= 5 ? 1 : min;
}
function rowsFor(frets, start) {
  const fr = frets.filter(f => f != null && f > 0);
  const max = fr.length ? Math.max(...fr) : 0;
  return Math.max(4, Math.min(7, max - start + 1));
}
/* geometry shared by static and editable diagrams */
function geo(rows, big) {
  const L = big ? 46 : 26, R = big ? 14 : 8, T = big ? 34 : 24, sp = big ? 34 : 15, fh = big ? 40 : 18;
  return { L, sp, T, fh, W: L + sp * 5 + R, H: T + fh * rows + (big ? 34 : 6), x: i => L + i * sp, y: r => T + r * fh, r: big ? 13 : 6.2 };
}
function diagram(ch, opt) {
  opt = opt || {};
  const frets = ch.frets, big = !!opt.big;
  const start = windowStart(frets, ch.pos);
  const rows = rowsFor(frets, start);
  const g = geo(rows, big);
  const fingers = ch.fingers || [];
  let s = `<svg class="dg${big ? ' big' : ''}" viewBox="0 0 ${g.W} ${g.H}" role="img" aria-label="${esc((ch.name || 'Chord') + ' ' + shapeText(frets))}">`;
  for (let r = 0; r <= rows; r++) s += `<line class="fr" x1="${g.x(0)}" x2="${g.x(5)}" y1="${g.y(r)}" y2="${g.y(r)}"/>`;
  if (start === 1) s += `<rect class="${ch.capo ? 'capo' : 'nut'}" x="${g.x(0) - 1}" y="${g.T - (big ? 5 : 3)}" width="${g.sp * 5 + 2}" height="${big ? 6 : 3.5}" rx="1.5"/>`;
  else if (!big) s += `<text class="fn" x="${g.L - 8.5}" y="${g.y(0) + g.fh * 0.62}" text-anchor="end">${start}</text>`;
  for (let i = 0; i < 6; i++) s += `<line class="st" x1="${g.x(i)}" x2="${g.x(i)}" y1="${g.y(0)}" y2="${g.y(rows)}" style="stroke-width:${big ? (2.2 - i * 0.25) : (1.3 - i * 0.12)}"/>`;
  if (big) for (let r = 0; r < rows; r++) s += `<text class="fn" x="${g.L - 22}" y="${g.y(r) + g.fh * 0.6}" text-anchor="end">${start + r}</text>`;
  (ch.barres || []).forEach(b => {
    if (b.fret < start || b.fret >= start + rows) return;
    const y = g.y(b.fret - start) + g.fh / 2;
    s += `<rect class="barre" x="${g.x(b.from) - g.r}" y="${y - g.r}" width="${g.x(b.to) - g.x(b.from) + g.r * 2}" height="${g.r * 2}" rx="${g.r}"/>`;
  });
  frets.forEach((f, i) => {
    const x = g.x(i), ty = g.T - (big ? 17 : 10);
    if (f == null) { const k = big ? 6 : 3; s += `<path class="mx" d="M${x - k} ${ty - k}L${x + k} ${ty + k}M${x + k} ${ty - k}L${x - k} ${ty + k}"/>`; return; }
    if (f === 0) { s += `<circle class="op" cx="${x}" cy="${ty}" r="${big ? 6.5 : 3.4}"/>`; return; }
    if (f < start || f >= start + rows) return;
    const y = g.y(f - start) + g.fh / 2;
    const bar = (ch.barres || []).find(b => b.fret === f && i >= b.from && i <= b.to);
    if (!bar) s += `<circle class="dot" cx="${x}" cy="${y}" r="${g.r}"/>`;
    if (opt.fingers !== false && fingers[i] && (!bar || i === bar.from)) s += `<text class="fg" x="${x}" y="${y + (big ? 4.6 : 2.3)}" text-anchor="middle">${fingers[i] === 5 ? 'T' : fingers[i]}</text>`;
  });
  if (big && opt.tuning) {
    const snd = sounding(frets, opt.tuning, ch.capo);
    snd.forEach((m, i) => { s += `<text class="sn${m == null ? ' off' : ''}" x="${g.x(i)}" y="${g.y(rows) + 22}" text-anchor="middle">${m == null ? '' : esc(noteName(m))}</text>`; });
  }
  return s + '</svg>';
}
G.diagram = diagram;
G.windowStart = windowStart;

/* ---------- interactive chord editor ---------- */
function chordEditor(host, ch, tuningFn, onChange) {
  const hist = [], fut = [];
  let tool = 'place';
  const snap = () => JSON.stringify({ frets: ch.frets, fingers: ch.fingers, barres: ch.barres, pos: ch.pos, fingersAuto: ch.fingersAuto });
  const push = () => { hist.push(snap()); if (hist.length > 80) hist.shift(); fut.length = 0; };
  const apply = s => { Object.assign(ch, JSON.parse(s)); changed(true); };
  function changed(skipAuto) {
    if (ch.fingersAuto !== false && !skipAuto) ch.fingers = autoFingers(ch.frets, ch.barres);
    render(); onChange && onChange();
  }
  function setPos(p) { ch.pos = clamp(p, 1, 20); render(); onChange && onChange(); }
  function render() {
    const start = ch.pos || windowStart(ch.frets);
    if (!ch.pos) ch.pos = start;
    const rows = Math.max(5, rowsFor(ch.frets, start));
    const g = geo(rows, true);
    const tn = tuningFn();
    const snd = sounding(ch.frets, tn, ch.capo);
    let s = `<svg class="dg big edit" viewBox="0 0 ${g.W} ${g.H}" aria-label="Chord diagram editor">`;
    s += diagram(Object.assign({}, ch, { pos: start }), { big: true, tuning: tn }).replace(/^<svg[^>]*>|<\/svg>$/g, '');
    /* hit areas */
    for (let i = 0; i < 6; i++) {
      s += `<rect class="hit top" data-s="${i}" data-r="-1" x="${g.x(i) - g.sp / 2}" y="0" width="${g.sp}" height="${g.T - 2}"/>`;
      for (let r = 0; r < rows; r++) s += `<rect class="hit" data-s="${i}" data-r="${r}" x="${g.x(i) - g.sp / 2}" y="${g.y(r)}" width="${g.sp}" height="${g.fh}"/>`;
    }
    s += '</svg>';
    const name = chordName(snd);
    host.innerHTML = `
      <div class="ce-tools" role="toolbar" aria-label="Diagram tools">
        <div class="seg" role="radiogroup" aria-label="Tap mode">
          ${['place', 'finger', 'barre'].map(t => `<button type="button" role="radio" aria-checked="${tool === t}" data-tool="${t}">${{ place: 'Notes', finger: 'Fingers', barre: 'Barre' }[t]}</button>`).join('')}
        </div>
        <div class="pos"><button type="button" class="ib" data-pos="-1" aria-label="Move window down the neck">&lsaquo;</button><span>Fret ${start}</span><button type="button" class="ib" data-pos="1" aria-label="Move window up the neck">&rsaquo;</button></div>
      </div>
      <div class="ce-svg">${s}</div>
      <p class="ce-hint">${{ place: 'Tap a fret to place a finger, tap it again to lift it. Tap above the nut to switch a string between open and muted.', finger: 'Tap a dot to cycle its finger: 1, 2, 3, 4, thumb, none.', barre: 'Tap a dot to barre from that string across to string 1. Tap the barre to remove it.' }[tool]}</p>
      <div class="ce-read"><span class="mono" title="Shape, string 6 to 1">${esc(shapeText(ch.frets))}</span><span class="muted">${esc(snd.filter(m => m != null).map(noteName).join(' ') || 'No notes')}</span><span>${name ? 'Sounds like <b>' + esc(name) + '</b>' : ''}</span></div>`;
  }
  function tapCell(si, r) {
    const start = ch.pos || 1;
    push();
    if (r < 0) {
      if (ch.frets[si] == null) ch.frets[si] = 0;
      else if (ch.frets[si] === 0) ch.frets[si] = null;
      else ch.frets[si] = 0;
      ch.barres = (ch.barres || []).filter(b => !(si >= b.from && si <= b.to && ch.frets[si] !== b.fret));
      return changed();
    }
    const f = start + r;
    if (tool === 'place') {
      const inB = (ch.barres || []).find(b => b.fret === f && si >= b.from && si <= b.to);
      if (ch.frets[si] === f) { ch.frets[si] = 0; if (inB) ch.barres = ch.barres.filter(b => b !== inB); }
      else {
        ch.frets[si] = f;
        if (ch.fingersAuto === false) {
          ch.fingers = (ch.fingers || ch.frets.map(() => 0)).slice();
          const used = new Set(ch.fingers.filter((x, i) => i !== si && ch.frets[i] > 0));
          ch.fingers[si] = [1, 2, 3, 4].find(x => !used.has(x)) || 0;
        }
      }
      return changed();
    }
    if (tool === 'finger') {
      if (ch.frets[si] !== f) { ch.frets[si] = f; return changed(); }
      ch.fingersAuto = false;
      ch.fingers = ch.fingers || ch.frets.map(() => 0);
      const order = [1, 2, 3, 4, 5, 0];
      ch.fingers[si] = order[(order.indexOf(ch.fingers[si] || 0) + 1) % order.length];
      return changed(true);
    }
    if (tool === 'barre') {
      const ex = (ch.barres || []).find(b => b.fret === f && si >= b.from && si <= b.to);
      if (ex) {
        ch.barres = ch.barres.filter(b => b !== ex);
        for (let i = ex.from + 1; i <= ex.to; i++) if (ch.frets[i] === f) ch.frets[i] = 0;
      } else {
        ch.frets[si] = f;
        for (let i = si + 1; i < 6; i++) if (ch.frets[i] == null || ch.frets[i] < f) ch.frets[i] = f;
        ch.barres = [{ fret: f, from: si, to: 5 }];
      }
      return changed();
    }
  }
  host.addEventListener('click', e => {
    const t = e.target.closest('[data-tool],[data-pos],.hit');
    if (!t) return;
    if (t.dataset.tool) { tool = t.dataset.tool; render(); return; }
    if (t.dataset.pos) { setPos((ch.pos || 1) + parseInt(t.dataset.pos, 10)); return; }
    tapCell(parseInt(t.dataset.s, 10), parseInt(t.dataset.r, 10));
  });
  render();
  return {
    render,
    undo() { if (!hist.length) return false; fut.push(snap()); apply(hist.pop()); return true; },
    redo() { if (!fut.length) return false; hist.push(snap()); apply(fut.pop()); return true; },
    setShape(fr) { push(); ch.frets = fr; ch.barres = []; ch.pos = windowStart(fr); changed(); },
    clear() { push(); ch.frets = [0, 0, 0, 0, 0, 0]; ch.barres = []; ch.fingersAuto = true; ch.pos = 1; changed(); },
    autoFinger() { push(); ch.fingersAuto = true; changed(); }
  };
}
G.chordEditor = chordEditor;

/* ---------- fretboard ---------- */
function fretboard(tuning, capo, opt) {
  opt = opt || {};
  const frets = opt.frets || 15, hi = opt.highlight || null, root = opt.root;
  const marks = opt.marks || [];
  const cw = 46, rh = 26, L = 44, T = 16;
  const W = L + cw * (frets + 1) + 10, H = T + rh * 6 + 22;
  let s = `<svg class="fb" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Fretboard">`;
  [3, 5, 7, 9, 15].concat([12]).forEach(f => { if (f <= frets) { const x = L + cw * f + cw / 2; s += f === 12 ? `<circle class="inl" cx="${x}" cy="${T + rh * 2}" r="4"/><circle class="inl" cx="${x}" cy="${T + rh * 4}" r="4"/>` : `<circle class="inl" cx="${x}" cy="${T + rh * 3}" r="4"/>`; } });
  for (let f = 0; f <= frets + 1; f++) s += `<line class="${f === 1 ? 'nutl' : 'frl'}" x1="${L + cw * f}" x2="${L + cw * f}" y1="${T + rh / 2}" y2="${T + rh * 5.5}"/>`;
  for (let r = 0; r < 6; r++) {
    const si = 5 - r, y = T + rh * r + rh / 2;
    s += `<line class="stl" x1="${L}" x2="${L + cw * (frets + 1)}" y1="${y}" y2="${y}" style="stroke-width:${0.9 + r * 0.25}"/>`;
    s += `<text class="sl" x="${L - 12}" y="${y + 4.5}" text-anchor="end">${esc(pcName(tuning.notes[si] + (capo || 0)))}</text>`;
    for (let f = 0; f <= frets; f++) {
      const m = tuning.notes[si] + (capo || 0) + f;
      const x = L + cw * f + cw / 2;
      const mk = marks.find(k => k.s === si && k.f === f);
      const on = mk || (hi ? hi.has(G.pc(m)) : opt.all);
      if (!on) continue;
      const isRoot = root != null && G.pc(m) === root;
      s += `<g class="nt${mk ? ' mk' : ''}${isRoot ? ' rt' : ''}"><rect x="${x - 15}" y="${y - 10}" width="30" height="20" rx="10"/><text x="${x}" y="${y + 4.5}" text-anchor="middle">${esc(pcName(m))}</text></g>`;
    }
  }
  for (let f = 0; f <= frets; f++) s += `<text class="fl" x="${L + cw * f + cw / 2}" y="${H - 4}" text-anchor="middle">${f === 0 ? (capo ? 'capo' : 'open') : f}</text>`;
  return s + '</svg>';
}
G.fretboard = fretboard;
}
