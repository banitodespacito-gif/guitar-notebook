/* Guitar notebook: experimental progressions written by Claude.
   Accepting one copies it into the main progressions list. Decisions live in settings.exp,
   so they travel with backups: { [id]: { s: 'accepted' | 'denied', pid, at, note } } */
{
const G = window.G;
const { $, $$, esc, uid, clone, shapeText, parseShape, sounding, snapTuning, diagram, LIB } = G;
const main = () => $('#main');

/* open D, no capo. Shapes string 6 to string 1. Names are for no capo. */
const BATCH = 'Open D, 9 Dec 2026';
const EXP = [
  { id: 'x-od-01', n: 'Roof lament', m: 'Bass under the open roof', bpm: 60,
    c: [['x20000', 'Bm7'], ['x00100', 'Dsus4/A'], ['5x0000', 'Gmaj9 (no 3rd)'], ['440000', 'Dmaj7/F#']],
    bass: 'B A G F#', out: '',
    why: 'The lament bass B A G F# walks down under strings 4 to 1, which stay an open D triad. The only other move is a sigh on string 3 (F#3 up to G3 and back). It starts on Bm and never lands on the open strum.',
    play: 'Thumb on the bass, then strings 3, 2, 1 one at a time.' },
  { id: 'x-od-02', n: 'Pedal sigh', m: 'Triad slide over a D pedal', bpm: 58, rule: true,
    c: [['077700', 'A/D'], ['055500', 'Gadd9/D'], ['055400', 'Gm(add9)/D'], ['044300', 'Dmaj7']],
    bass: 'D D D D', out: 'Bb',
    why: 'Open string 6 rings D under all four chords while the barre on strings 5 to 3 slides down. Every upper voice falls by a half or whole step. The Gm chord puts Bb3 a half step above the open A3, and the next chord resolves it.',
    play: 'Let string 6 ring. Strum slowly, or pluck strings 5, 4, 3 together and then 2 and 1.' },
  { id: 'x-od-03', n: 'Falling inner line', m: 'Bass under the roof, one moving voice', bpm: 64,
    c: [['554000', 'Gmaj9 (no 3rd)'], ['772000', 'Dadd9/A'], ['440000', 'Dmaj7/F#'], ['220100', 'Em11']],
    bass: 'G A F# E', out: '',
    why: 'String 4 walks down F#3, E3, D3, then string 3 lifts F#3 to G3 on the Em11. It goes IV to ii with no V to I anywhere, so it never sounds finished. All notes are in D major.',
    play: 'Pick string 4 a little louder than the rest so the falling line comes through.' },
  { id: 'x-od-04', n: 'Four chords from vi', m: 'Bass under the roof', bpm: 66,
    c: [['x20000', 'Bm7'], ['5x0000', 'Gmaj9 (no 3rd)'], ['440000', 'Dmaj7/F#'], ['x02100', 'A7sus4']],
    bass: 'B G F# A', out: '',
    why: 'The common vi IV I V loop, voiced for this tuning. Three of the four chords take one or two fingers. The A7sus4 never resolves to plain A, so the loop keeps hanging.',
    play: 'Works strummed or plucked. Try one strum per chord and let it ring.' },
  { id: 'x-od-05', n: 'Lydian II', m: 'Major II chord, a Midwest emo colour', bpm: 72,
    c: [['002000', 'Dadd9'], ['222200', 'E7(add11)'], ['554000', 'Gmaj9 (no 3rd)'], ['444000', 'Dmaj7/F#']],
    bass: 'D E G F#', out: 'G#',
    why: 'The E chord brings in G#3, a half step under the open A3. That rub falls back to F#3 on the next chord, so it resolves inside the loop. The bright-but-aching sound comes from that one note.',
    play: 'Strum. The E7 shape is a three-finger barre on fret 2 plus string 3.' },
  { id: 'x-od-06', n: 'Two-finger slide', m: 'One small shape slides, open strings ring', bpm: 76,
    c: [['x99000', 'Bm7/F#'], ['x77000', 'Dadd9/E'], ['x55000', 'Gmaj9/D'], ['x44000', 'Dmaj7/C#']],
    bass: 'F# E D C#', out: '',
    why: 'The same two-finger shape on strings 5 and 4 slides from fret 9 to 7 to 5 to 4. String 4 plays a falling scale B3, A3, G3, F#3 while F#3, A3, D4 hold on top. This is the twinkly method.',
    play: 'Pick string 4, then 3, 2, 1 going up. For a lower sound, let open string 6 ring too.' },
  { id: 'x-od-07', n: 'Chromatic lament', m: 'Bass under the roof, half-step bass', bpm: 60,
    c: [['x20000', 'Bm7'], ['x10100', 'Gm(add9)/Bb'], ['x00000', 'D/A'], ['5x0000', 'Gmaj9 (no 3rd)']],
    bass: 'B Bb A G', out: 'Bb',
    why: 'The bass falls B, Bb, A, G by half steps. The Bb chord is the minor iv (Gm) with Bb in the bass, the classic sad swap. Above it, only string 3 moves.',
    play: 'Thumb on the bass, fingers on strings 3, 2, 1.' },
  { id: 'x-od-08', n: 'Pedal descent', m: 'Triad slide over a D pedal', bpm: 62, rule: true,
    c: [['055500', 'Gadd9/D'], ['033300', 'F/D'], ['022200', 'E/D'], ['000000', 'D']],
    bass: 'D D D D', out: 'C, F, G#',
    why: 'Three triads fall by step (G, F, E, D) over open D. It is a darker take on how Lizzy McAlpine\'s Doomsday is built. Two chords sit outside the key, which breaks your old one-borrowed-chord rule on purpose: this loop tests how far the D pedal can carry outside chords.',
    play: 'Slide the three-string barre down. Let string 6 and strings 2 and 1 ring the whole time.' },
  { id: 'x-od-09', n: 'Gardener walk', m: 'From a real song', bpm: 70, found: 'The Tallest Man on Earth, The Gardener (verse, open D capo 6)',
    c: [['000000', 'D'], ['x40000', 'Dmaj7/C#'], ['x20020', 'Bm'], ['x20120', 'G/B']],
    bass: 'D C# B B', out: '',
    why: 'Copied from the song\'s chord sheet. The bass falls D, C#, B while nothing else moves, then strings 2 and 3 turn Bm into G/B. It is the clearest real example of the bass-under-the-roof method.',
    play: 'Fingerpicked in the song. Keep the open strings ringing over each bass change.' },
  { id: 'x-od-10', n: 'Minor iv turn', m: 'One borrowed chord', bpm: 62,
    c: [['440000', 'Dmaj7/F#'], ['555400', 'Gm(add9)'], ['x20000', 'Bm7'], ['x02100', 'A7sus4']],
    bass: 'F# G B A', out: 'Bb',
    why: 'New for this batch. It starts on Dmaj7 with the third in the bass, which you preferred in the DAEAC#E rankings. The Gm(add9) rubs Bb3 against open A3, then Bm7 lets it fall to A3. The loop ends on an unresolved A7sus4.',
    play: 'Strum gently. The Gm shape is the fret 5 barre with string 3 at fret 4.' },
  { id: 'x-od-11', n: 'High falling line', m: 'High shape over a D pedal', bpm: 66,
    c: [['0.12.11.0.0.0', 'Dmaj7 (high)'], ['0.10.9.0.0.0', 'G/D (high)'], ['097000', 'D (high)'], ['077000', 'Dadd9']],
    bass: 'D D D D', out: '',
    why: 'New for this batch, based on the intro of dumpuppy\'s Time. Strings 5 and 4 play a two-note shape that walks down the neck while open D rings low and open F#3, A3, D4 ring on top. String 4 falls C#4, B3, A3.',
    play: 'Pick string 6, then strings 5 and 4 together, then 3, 2, 1.' },
  { id: 'x-od-12', n: 'Em11 turn', m: 'Bass under the roof, one moving voice', bpm: 64,
    c: [['x20020', 'Bm'], ['220100', 'Em11'], ['5x0000', 'Gmaj9 (no 3rd)'], ['4x0020', 'Bm/F#']],
    bass: 'B E G F#', out: '',
    why: 'New for this batch. A new bass note on every chord and only small moves on top: string 2 goes B3 to A3 and back, string 3 goes F#3 to G3 and back. It starts and ends on B minor, so it stays sad.',
    play: 'Plucked, thumb on the bass. The Em11 is a two-finger shape plus string 3.' },
  { id: 'x-od-13', n: 'Falling top line', m: 'Bass under the roof, melody on string 2', bpm: 60,
    c: [['4x0040', 'Dmaj7/F#'], ['5x0020', 'Gmaj7'], ['x20000', 'Bm7'], ['x02300', 'Asus4']],
    bass: 'F# G B A', out: '',
    why: 'New for this batch. String 2 plays the melody C#4, B3, A3, A3 while the bass climbs F#, G, B and drops to A. The first chord puts C#4 a half step under the open D4 on top, a rub like the ones you kept in DAEAC#E.',
    play: 'Pick string 2 last on each chord so the top line is clear.' }
];

const settings = () => LIB.settings;
const states = () => (settings().exp = settings().exp || {});
function stateOf(e) {
  const s = states()[e.id];
  if (s && s.s === 'accepted') { const p = G.get(s.pid); if (!p || p.deleted) return Object.assign({}, s, { s: 'open', gone: true }); }
  return s || { s: 'open' };
}
function setState(id, patch) { states()[id] = Object.assign({}, states()[id] || {}, patch); G.saveSettings(); }
const tuning = () => snapTuning(G.PRESETS.find(t => t.id === 't-opend'));
function asProg(e) {
  const items = e.c.map(([s, name]) => { const frets = parseShape(s); return { k: uid('k'), name, frets, fingers: [], fingersAuto: true, barres: [], pos: G.windowStart(frets), beats: 4, ref: null }; });
  return { id: e.id, name: e.n, items, tuning: tuning(), capo: 0, bpm: e.bpm };
}
function accept(e) {
  const st = states()[e.id] || {};
  const x = asProg(e);
  const notes = [e.why, 'How to play: ' + e.play, 'Bass: ' + e.bass + (e.out ? '. Notes outside D major: ' + e.out : '. All notes in D major') + '.']
    .concat(e.found ? ['Source: ' + e.found + '.'] : [])
    .concat(st.note ? ['Your note: ' + st.note] : [])
    .concat(['Accepted from Experimental progressions (' + BATCH + '). Shapes work at any capo; the chord names are for no capo.']).join('\n\n');
  const p = G.save(Object.assign(G.newProg(), { name: e.n, items: x.items, tuning: x.tuning, capo: 0, bpm: e.bpm, tags: ['open d', 'experimental'], notes }));
  setState(e.id, { s: 'accepted', pid: p.id, at: Date.now() });
  return p;
}

let player = null;
function viewExperimental() {
  let showDone = false;
  const draw = () => {
    const rows = EXP.map(e => ({ e, st: stateOf(e) }));
    const open = rows.filter(r => r.st.s === 'open'), acc = rows.filter(r => r.st.s === 'accepted'), den = rows.filter(r => r.st.s === 'denied');
    main().innerHTML = `<div class="page">
      <header class="ph"><div><h1>Progressions</h1><p class="muted">${open.length} waiting · ${acc.length} accepted · ${den.length} denied</p></div></header>
      ${G.progTabs('exp')}
      <p class="muted xp-lead">Loops Claude wrote for open D (DADF#AD), from the 6 December research. Shapes are written string 6 to string 1 and work at any capo; the names are for no capo. Accept moves a loop into My progressions. Deny hides it here.</p>
      ${open.length ? `<ul class="plist">${open.map(r => row(r.e, r.st)).join('')}</ul>` : `<div class="empty"><p>Nothing waiting. Ask Claude for a new batch.</p></div>`}
      ${acc.length || den.length ? `<button type="button" class="btn ghost sm xp-more" id="xpDone">${showDone ? 'Hide' : 'Show'} accepted and denied</button>` : ''}
      ${showDone && acc.length ? `<h2 class="xp-h">Accepted</h2><ul class="plist">${acc.map(r => doneRow(r.e, r.st)).join('')}</ul>` : ''}
      ${showDone && den.length ? `<h2 class="xp-h">Denied</h2><ul class="plist">${den.map(r => doneRow(r.e, r.st)).join('')}</ul>` : ''}
    </div>`;
    const more = $('#xpDone'); if (more) more.onclick = () => { showDone = !showDone; draw(); };
    $$('.xp-note').forEach(t => { t.onchange = () => setState(t.dataset.note, { note: t.value.trim() }); });
  };
  const strip = e => `<div class="pr-s">${asProg(e).items.map((it, i) => `<button type="button" class="pr-c xp-c" data-chord="${e.id}:${i}" aria-label="Play ${esc(it.name)}">${diagram(Object.assign({}, it, { capo: 0 }))}<span>${esc(it.name)}</span><span class="mono small muted">${esc(shapeText(it.frets))}</span></button>`).join('')}</div>`;
  const row = (e, st) => `<li class="prow xp" data-id="${e.id}">
      <div class="pr-h"><b class="xp-n">${esc(e.n)}</b><span class="muted small">${esc(e.m)}${e.rule ? ' · tests your old rules' : ''}${st.gone ? ' · you deleted it from My progressions' : ''}</span>
        <span class="row gap"><button type="button" class="btn ghost sm" data-xplay="${e.id}">Play</button></span></div>
      ${strip(e)}
      <p class="xp-why">${esc(e.why)}</p>
      <p class="small muted">Bass ${esc(e.bass)}${e.out ? ' · outside D major: ' + esc(e.out) : ' · all in D major'} · ${e.bpm} bpm${e.found ? ' · source: ' + esc(e.found) : ''}</p>
      <p class="small">${esc(e.play)}</p>
      <label class="fld xp-nf"><span class="small muted">Note (goes with it if you accept)</span><input class="xp-note" data-note="${e.id}" type="text" value="${esc(st.note || '')}" placeholder="Optional"></label>
      <div class="row gap"><button type="button" class="btn primary sm" data-acc="${e.id}">Accept</button><button type="button" class="btn ghost sm" data-den="${e.id}">Deny</button></div>
    </li>`;
  const doneRow = (e, st) => `<li class="prow xp done">
      <div class="pr-h"><b class="xp-n">${esc(e.n)}</b><span class="muted small">${e.c.map(c => esc(c[0])).join('  ')}</span>
        <span class="row gap">${st.s === 'accepted' ? `<a class="btn ghost sm" href="#p-${esc(st.pid)}">Open</a>` : `<button type="button" class="btn ghost sm" data-back="${e.id}">Bring back</button>`}</span></div>
    </li>`;
  main().onclick = ev => {
    const t = ev.target;
    const ch = t.closest('[data-chord]');
    if (ch) { const [id, i] = ch.dataset.chord.split(':'); const e = EXP.find(x => x.id === id); const it = asProg(e).items[+i]; G.stopAll(); G.strum(sounding(it.frets, tuning(), 0)); return; }
    const pl = t.closest('[data-xplay]');
    if (pl) {
      const id = pl.dataset.xplay;
      if (player && player.id === id) { G.stopAll(); player = null; return; }
      $$('[data-xplay]').forEach(b => b.textContent = 'Play');
      const e = EXP.find(x => x.id === id), li = pl.closest('.prow');
      const pp = G.playProg(asProg(e), i => { $$('.pr-c', li).forEach((c, j) => c.classList.toggle('playing', j === i)); if (i < 0) { pl.textContent = 'Play'; player = null; } });
      if (pp) { player = pp; pp.id = id; pl.textContent = 'Stop'; }
      return;
    }
    const a = t.closest('[data-acc]');
    if (a) { G.stopAll(); const e = EXP.find(x => x.id === a.dataset.acc); const inp = $(`.xp-note[data-note="${e.id}"]`); if (inp) setState(e.id, { note: inp.value.trim() }); const p = accept(e); G.toast(`${e.n} moved to My progressions`); draw(); return p; }
    const d = t.closest('[data-den]');
    if (d) { G.stopAll(); const id = d.dataset.den; const inp = $(`.xp-note[data-note="${id}"]`); setState(id, { s: 'denied', at: Date.now(), note: inp ? inp.value.trim() : '' }); G.toast('Denied. It is under "Show accepted and denied" if you change your mind.'); draw(); return; }
    const b = t.closest('[data-back]');
    if (b) { setState(b.dataset.back, { s: 'open', at: Date.now() }); draw(); }
  };
  draw();
}
const progTabs = cur => `<div class="seg xp-tabs" role="tablist" aria-label="Progression lists">
    <a role="tab" href="#progressions" aria-selected="${cur === 'mine'}" class="${cur === 'mine' ? 'on' : ''}">My progressions</a>
    <a role="tab" href="#engine" aria-selected="${cur === 'engine'}" class="${cur === 'engine' ? 'on' : ''}">Engine</a>
    <a role="tab" href="#experimental" aria-selected="${cur === 'exp'}" class="${cur === 'exp' ? 'on' : ''}">Experimental${(() => { const n = EXP.filter(e => stateOf(e).s === 'open').length; return n ? ' <span class="xp-count">' + n + '</span>' : ''; })()}</a>
  </div>`;
Object.assign(G, { viewExperimental, progTabs, EXP });
}
