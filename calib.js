/* Guitar notebook: calibration. Test riffs for the current tuning, takes uploaded by the player,
   a score for each take, and settings learnt from all takes. Takes live in db collection gl-calib. */
{
const G = window.G;
const { $, $$, esc, uid, clamp, fmtDate, fmtDur, noteName, tLabel, snapTuning, LIB } = G;
const main = () => $('#main');
const COL = 'gl-calib';

/* string numbers as a player says them (6 = lowest); stored as index 0 = string 6 */
const n = (str, f) => [6 - str, f];
const TESTS = [
  { id: 'open', name: 'Open strings', mode: 'single', bpm: 80,
    how: 'Pick each open string once, low to high and back down. Let every string ring.',
    steps: [[n(6, 0)], [n(5, 0)], [n(4, 0)], [n(3, 0)], [n(2, 0)], [n(1, 0)], [n(2, 0)], [n(3, 0)], [n(4, 0)], [n(5, 0)], [n(6, 0)]] },
  { id: 'line', name: 'Single-note line, muted', mode: 'single', bpm: 80,
    how: 'Pick every note. Lift your finger or mute each note before the next one, so only one note sounds at a time.',
    steps: [[n(4, 0)], [n(4, 2)], [n(4, 4)], [n(3, 2)], [n(3, 0)], [n(3, 2)], [n(2, 0)], [n(2, 3)], [n(2, 5)], [n(1, 2)], [n(1, 0)], [n(2, 3)], [n(3, 2)], [n(4, 4)], [n(4, 2)], [n(4, 0)]] },
  { id: 'repeat', name: 'Same note, picked again', mode: 'single', bpm: 80,
    how: 'Pick each note four times while it still rings. This checks that a re-picked string counts and a ringing one does not.',
    steps: [[n(5, 0)], [n(5, 0)], [n(5, 0)], [n(5, 0)], [n(3, 2)], [n(3, 2)], [n(3, 2)], [n(3, 2)], [n(1, 3)], [n(1, 3)], [n(1, 3)], [n(1, 3)]] },
  { id: 'ring', name: 'Let-ring pattern', mode: 'mixed', bpm: 80,
    how: 'Pick one string at a time and let everything ring over the next notes, like an open-tuning riff.',
    steps: [[n(6, 0)], [n(4, 0)], [n(3, 2)], [n(2, 0)], [n(1, 0)], [n(2, 0)], [n(3, 2)], [n(4, 0)], [n(6, 5)], [n(4, 5)], [n(3, 4)], [n(2, 5)], [n(1, 5)], [n(2, 5)], [n(3, 4)], [n(4, 5)]] },
  { id: 'pairs', name: 'Two strings together', mode: 'mixed', bpm: 70,
    how: 'Pick both notes of each pair at the same moment, then move to the next pair.',
    steps: [[n(6, 0), n(4, 0)], [n(6, 2), n(4, 2)], [n(6, 4), n(4, 4)], [n(6, 5), n(4, 5)], [n(5, 0), n(3, 0)], [n(5, 2), n(3, 2)], [n(4, 0), n(2, 0)], [n(3, 0), n(1, 0)]] },
  { id: 'strum', name: 'Strummed chords', mode: 'chords', bpm: 60,
    how: 'Strum all six strings down, twice per chord: open, barre at 5, barre at 7, open again.',
    steps: [0, 0, 5, 5, 7, 7, 0, 0].map(f => [0, 1, 2, 3, 4, 5].map(s => [s, f])) },
  { id: 'legato', name: 'Hammer-ons, pull-offs, slides', mode: 'single', bpm: 70,
    how: 'Pick only the first note of each pair. Hammer on, pull off or slide to the second without picking it.',
    steps: [[n(3, 0)], [n(3, 2), 'h'], [n(3, 2)], [n(3, 0), 'p'], [n(2, 0)], [n(2, 3), 'h'], [n(2, 3)], [n(2, 0), 'p'], [n(1, 2)], [n(1, 4), 's'], [n(1, 4)], [n(1, 2), 's']] }
];
const stepNotes = st => st.filter(x => Array.isArray(x));
const stepTech = st => st.find(x => typeof x === 'string') || '';

/* ---------- profile (settings learnt from takes) ---------- */
let PROFILE = null, profileLoaded = false;
G.calibProfile = () => PROFILE;
G.reloadCalib = () => { profileLoaded = false; return loadProfile(); };
async function loadProfile() {
  if (profileLoaded || !G.db) return PROFILE;
  try { const d = await G.db.doc(COL + '/profile').get(); PROFILE = d.exists ? d.data() : null; profileLoaded = true; } catch (e) { console.warn(e); }
  return PROFILE;
}
(async function waitDb() {
  for (let i = 0; i < 80 && !G.db && LIB.mode !== 'local'; i++) await new Promise(r => setTimeout(r, 250));
  loadProfile();
})();

async function listTakes() {
  if (!G.db) return [];
  const snap = await G.db.collection(COL).get();
  const out = [];
  const docs = snap.docs || []; (docs.length ? docs : (snap.forEach ? (f => { const a = []; snap.forEach(d => a.push(d)); return a; })() : [])).forEach(d => { const v = d.data(); if (d.id !== 'profile' && v && v.kind === 'take') out.push(v); });
  return out.sort((a, b) => b.created - a.created);
}

/* ---------- helpers ---------- */
function refOf(test, tuning, capo) {
  const open = tuning.notes.map(m => m + (capo || 0)), out = [];
  test.steps.forEach((st, i) => stepNotes(st).forEach(([s, f]) => out.push({ t: i, p: open[s] + f, s, f })));
  return out;
}
function tabText(test, tuning, capo) {
  const names = tuning.notes.map(m => G.pcName(m + (capo || 0)));
  const blocks = [], per = 8;
  for (let i0 = 0; i0 < test.steps.length; i0 += per) {
    const rows = [0, 1, 2, 3, 4, 5].map(() => '');
    test.steps.slice(i0, i0 + per).forEach(st => {
      const ns = stepNotes(st), tech = stepTech(st);
      const cell = [0, 1, 2, 3, 4, 5].map(s => { const x = ns.find(q => q[0] === s); return x ? (tech === 'h' || tech === 'p' ? tech : tech === 's' ? '/' : '') + x[1] : ''; });
      const w = Math.max(1, ...cell.map(c => c.length));
      for (let s = 0; s < 6; s++) rows[s] += cell[s].padEnd(w, '-') + '--';
    });
    const out = [];
    for (let s = 5; s >= 0; s--) out.push(names[s].padEnd(2) + '|-' + rows[s] + '|');
    blocks.push(out.join('\n'));
  }
  return blocks.join('\n\n');
}
function playTest(test, tuning, capo) {
  const c = G.actx(); if (!c) { G.toast('Audio is not available here'); return 0; }
  const open = tuning.notes.map(m => m + (capo || 0)), step = 60 / test.bpm;
  const t0 = c.currentTime + 0.15;
  for (let k = 0; k < 4; k++) G.click(t0 + k * step, k === 0);
  const start = t0 + 4 * step;
  test.steps.forEach((st, i) => {
    const ns = stepNotes(st), when = start + i * step;
    if (ns.length > 2) G.strum(ns.map(([s, f]) => open[s] + f), when, 'down', 0.55, step * 1.6);
    else ns.forEach(([s, f]) => G.pluck(open[s] + f, when, 0.6, test.mode === 'single' && test.id === 'line' ? step * 0.8 : step * 2.5));
  });
  return (4 + test.steps.length) * step + 1;
}
const pct = v => Math.round(v * 100) + '%';
const nm = p => noteName(p);

/* ---------- view ---------- */
function viewCalibrate() {
  const { tuning, capo } = G.current();
  let takes = [], busy = false;
  main().innerHTML = `<div class="page calib">
    <div class="crumb"><a href="#riffs">Riffs</a></div>
    <header class="ph"><div><h1>Calibrate transcription</h1>
      <p class="muted">Play each test riff on your guitar and record it. ${G.STANDALONE ? 'Record my take uses this device\'s microphone; you can also upload a recording.' : 'On a phone, Record sound or Film it opens the phone\'s own recorder or camera and brings the take straight back here.'} The page knows exactly what you were asked to play, so it can see which notes it heard right, which it missed and which it made up. After each take it adjusts its settings to do better on all your takes so far.</p></div></header>
    <section class="cal-prof" id="calProf"><p class="muted small">Loading your takes…</p></section>
    <p class="small muted">Tests use the tuning chosen at the top, ${esc(tLabel(tuning))}${capo ? ', capo ' + capo : ''}. Frets are counted from the capo. Change the tuning there first if you play in another one. A quiet room and the phone about an arm's length from the guitar work best.</p>
    <div class="cal-list">${TESTS.map(t => `<section class="cal-t" data-t="${t.id}">
      <div class="cal-h"><h2 class="sh">${esc(t.name)}</h2><span class="small muted" data-cnt></span></div>
      <p class="small">${esc(t.how)}</p>
      <pre class="cal-tab mono">${esc(tabText(t, tuning, capo))}</pre>
      <div class="row gap wrap">
        <button type="button" class="btn ghost sm" data-hear>Hear it</button>
        ${G.STANDALONE ? `<button type="button" class="btn primary sm" data-rec>Record my take</button>` : ''}
        ${G.isPhone() && !G.STANDALONE ? `<label class="btn primary sm" for="ca-${t.id}">Record sound</label><input type="file" id="ca-${t.id}" data-file accept="audio/*" capture hidden>
        <label class="btn ghost sm" for="cv-${t.id}">Film it</label><input type="file" id="cv-${t.id}" data-file accept="video/*" capture="environment" hidden>` : ''}
        <label class="btn ${G.isPhone() || G.STANDALONE ? 'ghost' : 'primary'} sm" for="cf-${t.id}">Upload a take</label><input type="file" id="cf-${t.id}" data-file accept="audio/*,video/mp4,video/webm,.m4a,.mp3,.wav,.aac,.ogg,.flac,.webm" hidden>
        <span class="small muted">About ${t.bpm} beats a minute, one note or chord per beat. Your own tempo is fine.</span>
      </div>
      <div class="cal-res" data-res></div>
    </section>`).join('')}</div>
  </div>`;

  const drawProfile = () => {
    const el = $('#calProf');
    const n = takes.length;
    const P = PROFILE;
    el.innerHTML = `<div class="cal-sum">
      <div><h2 class="sh">Your settings</h2>
      ${P && P.params && P.v === window.GLListen.PROFILE_V ? `<p>Learnt from ${P.takes} take${P.takes === 1 ? '' : 's'} on ${esc(fmtDate(P.at))}. On those takes it gets ${pct(P.after)} of notes right, against ${pct(P.before)} with the starting settings. It keeps separate settings for single notes, mixed playing and strummed chords.</p>
        <p class="small muted">Every transcription now uses these settings.</p>`
        : `<p>${n >= 3 ? 'Not learnt yet.' : n ? `Settings are learnt from three takes or more, so ${3 - n} more to go. Different tests teach it different things.` : 'No takes yet. Start with the first two tests. Each take takes about half a minute to check.'}</p>`}
      <p class="small muted">${n} take${n === 1 ? '' : 's'} saved${guitarPitch()}.</p></div>
      <div class="row gap wrap">${n ? '<button type="button" class="btn ghost sm" id="calLearn">Learn again from all takes</button>' : ''}${P && P.params ? '<button type="button" class="btn ghost sm" id="calReset">Go back to starting settings</button>' : ''}</div>
    </div>`;
    const L = $('#calLearn'); if (L) L.onclick = () => learn(true);
    const R = $('#calReset'); if (R) R.onclick = async () => { PROFILE = null; try { await G.db.doc(COL + '/profile').delete(); } catch (e) { console.warn(e); } drawProfile(); G.toast('Back to the starting settings. Your takes are kept.'); };
  };
  const guitarPitch = () => {
    const c = takes.map(t => t.cents).filter(v => typeof v === 'number');
    if (!c.length) return '';
    const m = Math.round(c.reduce((a, b) => a + b, 0) / c.length);
    return Math.abs(m) < 8 ? '. Your guitar is close to standard pitch' : `. Your guitar sounds about ${Math.abs(m)} cents ${m > 0 ? 'sharp' : 'flat'} of standard pitch on average; the page corrects for that`;
  };
  const drawTakes = () => {
    TESTS.forEach(t => {
      const sec = main().querySelector(`[data-t="${t.id}"]`); if (!sec) return;
      const mine = takes.filter(k => k.test === t.id);
      sec.querySelector('[data-cnt]').textContent = mine.length ? mine.length + ' take' + (mine.length > 1 ? 's' : '') : '';
      sec.querySelector('[data-res]').innerHTML = mine.map(k => takeHTML(k, t)).join('');
    });
  };
  const takeHTML = (k, t) => {
    const s = k.score || {};
    const L = k.latest || s;
    return `<details class="cal-k" data-k="${k.id}"><summary><span><b>${pct(L.f1 || 0)}</b> right</span><span class="small muted">${L.tp} of ${L.tp + L.missed} notes found, ${L.extra} extra · ${esc(fmtDate(k.created))}${k.cents ? ' · guitar ' + (k.cents > 0 ? '+' : '') + k.cents + ' cents' : ''}</span></summary>
      ${compareHTML(k)}
      <div class="row gap wrap"><button type="button" class="btn ghost sm" data-play="${k.id}">Play my take</button><button type="button" class="btn ghost sm danger" data-del="${k.id}">Delete take</button></div>
    </details>`;
  };
  const compareHTML = k => {
    const rows = (k.pairs || []).map(({ a, b }) => {
      const A = a ? a.map(nm) : [], B = b ? b.slice() : [];
      const left = A.length ? A.map(x => { const i = B.indexOf(x); if (i >= 0) { B.splice(i, 1); return `<span class="ok">${esc(x)}</span>`; } return `<span class="miss">${esc(x)}</span>`; }).join(' ') : '<span class="muted">nothing</span>';
      const right = b && b.length ? b.map(x => { const ok = a && a.map(nm).includes(x); return `<span class="${ok ? 'ok' : 'extra'}">${esc(x)}</span>`; }).join(' ') : '<span class="muted">nothing</span>';
      return `<tr><td class="mono">${left}</td><td class="mono">${right}</td></tr>`;
    }).join('');
    return `<table class="cal-cmp"><thead><tr><th>Asked for</th><th>Heard</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="small muted"><span class="ok">Green</span> notes match. <span class="miss">Struck-through</span> notes were missed. <span class="extra">Rust</span> notes were heard but not asked for.</p>`;
  };

  const load = async () => {
    await loadProfile();
    try { takes = await listTakes(); } catch (e) { console.warn(e); }
    drawProfile(); drawTakes();
    if (takes.length >= 3 && !(PROFILE && PROFILE.v === window.GLListen.PROFILE_V)) learn(false);
  };
  load();

  main().onclick = async e => {
    const h = e.target.closest('[data-hear]');
    if (h) { const t = TESTS.find(x => x.id === h.closest('[data-t]').dataset.t); const d = playTest(t, tuning, capo); h.disabled = true; setTimeout(() => h.disabled = false, d * 1000); return; }
    const rb = e.target.closest('[data-rec]');
    if (rb) { recordTake(rb); return; }
    const p = e.target.closest('[data-play]');
    if (p) { const k = takes.find(x => x.id === p.dataset.play); if (!k) return; const url = await G.audioURL(k.audio); const a = new Audio(url); a.play().catch(() => G.toast('Could not play this take')); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const k = takes.find(x => x.id === d.dataset.del); if (!k) return;
      if (!confirm('Delete this take and its recording?')) return;
      try { await G.db.doc(COL + '/' + k.id).delete(); } catch (er) { G.toast('Could not delete the take'); return; }
      [k.audio && k.audio.id, k.an && k.an.id].forEach(id => id && G.assets && G.assets.delete(id).catch(() => {}));
      takes = takes.filter(x => x !== k); drawTakes(); drawProfile();
    }
  };
  $$('[data-file]').forEach(inp => inp.onchange = async () => {
    const f = inp.files && inp.files[0]; inp.value = '';
    if (!f) return;
    const t = TESTS.find(x => x.id === inp.closest('[data-t]').dataset.t);
    if (busy) { G.toast('One take at a time, please wait for the current one'); return; }
    busy = true;
    try { await addTake(t, f, inp.closest('[data-t]').querySelector('[data-res]')); }
    finally { busy = false; }
  });

  let live = null;
  async function recordTake(btn) {
    const sec = btn.closest('[data-t]'), t = TESTS.find(x => x.id === sec.dataset.t);
    if (live) {
      if (live.btn !== btn) { G.toast('Stop the recording that is running first'); return; }
      live.mr.stop(); return;
    }
    if (busy) { G.toast('One take at a time, please wait for the current one'); return; }
    let stream;
    try { stream = await G.openMic(); }
    catch (er) { G.toast('The microphone could not be opened. Allow it for this site in your browser settings, then try again.'); return; }
    const mt = G.recMime(), mr = new MediaRecorder(stream, mt ? { mimeType: mt, audioBitsPerSecond: 160000 } : undefined), chunks = [];
    const t0 = performance.now();
    live = { mr, btn };
    btn.classList.add('live');
    const tick = () => { if (!live || live.mr !== mr) return; btn.textContent = 'Stop and check · ' + fmtDur((performance.now() - t0) / 1000); requestAnimationFrame(tick); };
    tick();
    mr.ondataavailable = ev => { if (ev.data.size) chunks.push(ev.data); };
    mr.onstop = async () => {
      stream.getTracks().forEach(x => x.stop());
      live = null; btn.classList.remove('live'); btn.textContent = 'Record my take';
      const type = (mr.mimeType || mt || 'audio/webm');
      const file = new File(chunks, 'take.' + (/mp4/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm'), { type });
      if (file.size < 2000) { G.toast('The recording came out empty. Try again.'); return; }
      busy = true;
      try { await addTake(t, file, sec.querySelector('[data-res]')); } finally { busy = false; }
    };
    mr.start(500);
  }

  async function addTake(t, file, resEl) {
    const box = document.createElement('div'); box.className = 'cal-work'; resEl.prepend(box);
    const say = (msg, p) => { box.innerHTML = `<div class="bar"><span style="width:${Math.round((p || 0) * 100)}%"></span></div><p class="small">${esc(msg)}</p>`; };
    try {
      if (!G.db || !G.assets) throw new Error('Takes need the saved library, which is not available here');
      say('Reading the recording', 0.01);
      const buf = await G.decodeBlob(file);
      if (buf.duration > 90) throw new Error('This recording is longer than 90 seconds. Trim it to the test riff');
      const heard = await G.hear(buf, tuning, capo, { mode: t.mode, sens: 'mid', maxFret: 15 }, say, null, true);
      say('Comparing with the test riff and saving', 0.95);
      const ref = refOf(t, tuning, capo);
      const det = heard.notes.map(x => ({ t: x.startTimeSeconds, p: x.pitchMidi }));
      const sc = window.GLListen.score(ref, det);
      const audio = await G.storeAudio(file, file.name, buf);
      audio.dur = Math.round(buf.duration * 100) / 100;
      const anA = await G.assets.upload(new Blob([JSON.stringify(Object.assign(heard.packed, { rate: heard.rate, cents: heard.measured, lo: heard.lo, hi: heard.hi }))], { type: 'application/json' }), { type: 'application/json' });
      const take = {
        kind: 'take', id: uid('k'), test: t.id, mode: t.mode, created: Date.now(),
        tuning: snapTuning(tuning), capo: capo || 0, audio, an: { id: anA.id, size: anA.sizeBytes },
        cents: heard.measured, calibrated: heard.calibrated,
        ref: ref.map(r => ({ t: r.t, p: r.p, s: r.s, f: r.f })),
        heard: heard.notes.map(x => ({ t: Math.round(x.startTimeSeconds * 1000) / 1000, d: Math.round(x.durationSeconds * 1000) / 1000, p: x.pitchMidi, o: Math.round(x.onsetProb * 100) / 100, a: Math.round(x.amplitude * 100) / 100, soft: x.soft || undefined })),
        score: { tp: sc.tp, extra: sc.extra, missed: sc.missed, f1: Math.round(sc.f1 * 1000) / 1000 },
        pairs: pairsOf(sc)
      };
      await G.db.doc(COL + '/' + take.id).set(JSON.parse(JSON.stringify(take)));
      takes.unshift(take);
      box.remove(); drawTakes(); drawProfile();
      const det1 = main().querySelector(`[data-k="${take.id}"]`); if (det1) det1.open = true;
      if (takes.length >= 3) await learn(false);
    } catch (e) {
      console.error(e);
      box.innerHTML = `<p class="note">${esc(e.message || String(e))}. Nothing was saved.</p>`;
    }
  }
  function pairsOf(sc) {
    return sc.pairs.map(([i, j]) => ({ a: i == null ? null : sc.R[i].ps.slice(), b: j == null ? null : sc.D[j].ps.map(nm) }));
  }

  /* learn settings from every take: re-decode the stored model output with many settings, keep the best */
  async function learn(manual) {
    const el = $('#calProf');
    const usable = takes.filter(k => k.an && k.an.id && k.ref && k.ref.length);
    if (!usable.length) return;
    const note = document.createElement('p'); note.className = 'small'; el.appendChild(note);
    note.textContent = 'Learning from ' + usable.length + ' take' + (usable.length > 1 ? 's' : '') + '. This can take half a minute…';
    try {
      const L = window.GLListen, data = [];
      for (const k of usable) {
        const j = JSON.parse(await (await G.assetBlob(k.an.id)).text());
        const u = L.unpack(j);
        data.push({ an: u.an, onset: u.onset, ref: k.ref, lo: j.lo, hi: j.hi, k });
      }
      await new Promise(r => setTimeout(r, 30));
      const res = L.learn(data.map(d => Object.assign(d, { mode: d.k.mode })));
      /* refresh every take's score with the learnt settings */
      data.forEach(d => {
        const det = L.decode(d.an, d.onset, res.modes[d.k.mode] || res.params, d.lo, d.hi).map(x => ({ t: x.startTimeSeconds, p: x.pitchMidi }));
        const sc = L.score(d.ref, det);
        d.k.latest = { tp: sc.tp, extra: sc.extra, missed: sc.missed, f1: Math.round(sc.f1 * 1000) / 1000 };
        d.k.pairs = pairsOf(sc);
        G.db.doc(COL + '/' + d.k.id).set(JSON.parse(JSON.stringify(d.k))).catch(e => console.warn(e));
      });
      const prev = PROFILE;
      PROFILE = { v: res.v, params: res.params, modes: res.modes, before: res.before, after: res.after, takes: usable.length, at: Date.now() };
      await G.db.doc(COL + '/profile').set(PROFILE);
      note.remove(); drawProfile(); drawTakes();
      if (manual || !prev) G.toast(`Settings learnt from ${usable.length} take${usable.length > 1 ? 's' : ''}: ${pct(res.before)} right before, ${pct(res.after)} now`);
    } catch (e) {
      console.error(e);
      note.textContent = 'Learning failed: ' + (e.message || e) + '. The current settings stay.';
    }
  }
}

G.viewCalibrate = viewCalibrate;
G.CALIB_TESTS = TESTS;
}
