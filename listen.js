/* Guitar Notebook: turns Basic Pitch's raw output into played notes.
   Works on the model's per-frame note, onset and pitch-contour matrices plus an onset curve
   computed here from the audio. Shared by the transcribe dialog and the calibration page. */
(function (root) {
  'use strict';
  const FPS = 22050 / 256;

  /* ---------- audio onset curve (spectral flux), one value per model frame ---------- */
  function fft(re, im) {
    const n = re.length;
    for (let i = 1, j = 0; i < n; i++) {
      let bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (let len = 2; len <= n; len <<= 1) {
      const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
      for (let i = 0; i < n; i += len) {
        let cr = 1, ci = 0;
        for (let k = 0; k < len / 2; k++) {
          const a = i + k, b = a + len / 2;
          const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
          re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti;
          const nr = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = nr;
        }
      }
    }
  }
  function onsetCurve(x, nFrames) {
    const N = 2048, H = 256, half = N / 2, win = new Float32Array(N);
    for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
    const bins = 700; /* up to about 7.5 kHz */
    let prev = null;
    const flux = new Float32Array(nFrames), rms = new Float32Array(nFrames);
    const re = new Float32Array(N), im = new Float32Array(N);
    for (let t = 0; t < nFrames; t++) {
      const c = t * H; let e = 0;
      for (let i = 0; i < N; i++) { const k = c - half + i; const v = k >= 0 && k < x.length ? x[k] : 0; re[i] = v * win[i]; im[i] = 0; e += v * v; }
      rms[t] = Math.sqrt(e / N);
      fft(re, im);
      const mag = new Float32Array(bins);
      for (let k = 1; k < bins; k++) mag[k] = Math.log1p(100 * Math.hypot(re[k], im[k]));
      if (prev) { let s = 0; for (let k = 1; k < bins; k++) { const d = mag[k] - prev[k]; if (d > 0) s += d; } flux[t] = s; }
      prev = mag;
    }
    let mx = 0; for (const v of flux) if (v > mx) mx = v;
    if (mx > 0) for (let t = 0; t < nFrames; t++) flux[t] /= mx;
    let mr = 0; for (const v of rms) if (v > mr) mr = v;
    if (mr > 0) for (let t = 0; t < nFrames; t++) rms[t] /= mr;
    return { flux, rms };
  }

  /* ---------- how far the guitar is from A440, in cents ---------- */
  /* Basic Pitch's contour bins are a third of a semitone wide; an in-tune note peaks at bin 3*(midi-21)+1 */
  function tuningCents(an) {
    const vals = [], ws = [];
    const F = an.frames, C = an.contours;
    for (let t = 0; t < F.length; t++) {
      const f = F[t], c = C[t];
      for (let p = 0; p < 88; p++) {
        if (f[p] < 0.5) continue;
        const b = 3 * p + 1; if (b < 2 || b > 261) continue;
        let k = -1, best = -1;
        for (let j = -1; j <= 1; j++) if (c[b + j] > best) { best = c[b + j]; k = j; }
        if (best < 0.3) continue;
        const y0 = c[b + k - 1], y1 = c[b + k], y2 = c[b + k + 1], den = y0 - 2 * y1 + y2;
        const dx = den === 0 ? 0 : Math.max(-0.5, Math.min(0.5, 0.5 * (y0 - y2) / den));
        vals.push((k + dx) * 100 / 3); ws.push(f[p]);
      }
    }
    if (vals.length < 20) return 0;
    const idx = vals.map((v, i) => i).sort((a, b) => vals[a] - vals[b]);
    const tot = ws.reduce((a, b) => a + b, 0); let acc = 0;
    for (const i of idx) { acc += ws[i]; if (acc >= tot / 2) return Math.round(vals[i]); }
    return 0;
  }

  /* ---------- default settings; calibration searches over these ---------- */
  /* starting settings: learnt on 6 Dec 2026 from 19 calibration takes (open D, capo 1, phone mic) */
  const DEFAULTS = {
    fluxPeak: 0.15,   /* smallest audio onset peak that counts as a pick attack */
    fluxRel: 2.6,     /* peak must stand this far above the local median */
    onNew: 0.42,      /* model onset needed for a note at an attack */
    onStrong: 1.01,   /* model onset strong enough without an audio attack (above 1 = off) */
    rise: 0.12,       /* rise in note probability that marks a re-picked ringing string */
    onRe: 0.7,        /* or a model onset this strong on that string */
    sustain: 0.38,    /* note probability that keeps a note sounding */
    minDur: 0.1,      /* seconds */
    overtone: 0.75,   /* an octave or twelfth above a new note needs this share of its strength */
    neighbour: 0.7,   /* a semitone neighbour at the same attack needs this share */
    relMax: 0.6,      /* at one attack, notes weaker than this share of the strongest are dropped */
    maxPoly: 6,
    merge: 3,         /* attacks closer than this many frames (11.6 ms each) count as one */
    onWin: 14,        /* frames after an attack to look for a note's onset */
    aftWin: 18,       /* frames after an attack for the note to build up */
    level: 0.38,      /* note probability a new note must reach */
    glide: 1          /* drop the in-between notes of a slide */
  };
  const MODES = {
    single: { fluxRel: 1.2, rise: 0.18, onRe: 0.8, merge: 11, level: 0.46 },
    mixed: { onNew: 0.7, onWin: 10 },
    chords: { onNew: 0.3, rise: 0, onRe: 0.45, minDur: 0.04, overtone: 0, relMax: 0.2, merge: 8, onWin: 10, aftWin: 26, level: 0.2 }
  };
  const SENS = { few: { onNew: 0.07, level: 0.05, rise: 0.02 }, mid: {}, many: { onNew: -0.07, level: -0.05, rise: -0.03 } };

  function params(over) { return Object.assign({}, DEFAULTS, over || {}); }

  /* ---------- decoding ---------- */
  function pickAttacks(flux, P) {
    const n = flux.length, out = [];
    for (let t = 2; t < n - 2; t++) {
      const v = flux[t];
      if (v < P.fluxPeak || v < flux[t - 1] || v < flux[t + 1] || v < flux[t - 2] || v < flux[t + 2]) continue;
      const lo = Math.max(0, t - 20), hi = Math.min(n, t + 6), w = Array.from(flux.slice(lo, hi)).sort((a, b) => a - b);
      const med = w[w.length >> 1];
      if (v < med * P.fluxRel + 0.01) continue;
      if (out.length && t - out[out.length - 1].t < P.merge) { if (v > out[out.length - 1].v) out[out.length - 1] = { t, v }; continue; }
      out.push({ t, v });
    }
    return out;
  }

  /* lo, hi: playable midi range for the tuning. Returns notes in Basic Pitch's shape plus extras. */
  function decode(an, onset, P, lo, hi) {
    const F = an.frames, O = an.onsets, C = an.contours, n = F.length;
    const plo = Math.max(0, lo - 21), phi = Math.min(87, hi - 21);
    const attacks = pickAttacks(onset.flux, P);
    /* model onsets with no audio attack nearby (soft hammer-ons, pull-offs) */
    for (let t = 1; t < n - 1; t++) {
      let best = 0;
      for (let p = plo; p <= phi; p++) { const v = O[t][p]; if (v > best && v >= O[t - 1][p] && v >= O[t + 1][p]) best = v; }
      if (best >= P.onStrong && !attacks.some(a => Math.abs(a.t - t) <= 4)) attacks.push({ t, v: 0, soft: true });
    }
    attacks.sort((a, b) => a.t - b.t);
    const active = new Map(); /* pitch -> note being built */
    const notes = [];
    const avg = (p, a, b) => { a = Math.max(0, a); b = Math.min(n, b); if (b <= a) return 0; let s = 0; for (let t = a; t < b; t++) s += F[t][p]; return s / (b - a); };
    const end = (p, t0) => { /* first frame from t0 where the note fades out */
      let t = t0 + 2; while (t < n && (F[t][p] >= P.sustain || (t < t0 + 4))) t++; return t;
    };
    attacks.forEach((A, ai) => {
      const t = A.t, nextA = ai + 1 < attacks.length ? attacks[ai + 1].t : n;
      const cand = [];
      /* look ahead for the onset and for the note to build up: low strings in a strum take up to 0.2 s */
      const onEnd = Math.min(n - 1, t + P.onWin, nextA - 1), aftEnd = Math.min(n, t + P.aftWin, nextA + 1);
      for (let p = plo; p <= phi; p++) {
        let on = 0; for (let k = Math.max(0, t - 2); k <= onEnd; k++) if (O[k][p] > on) on = O[k][p];
        const need = A.soft ? P.onStrong : P.onNew;
        if (on < need) continue;
        let after = 0, peakF = t + 1;
        for (let k = t + 1; k < aftEnd - 1; k++) { const v = (F[k - 1][p] + F[k][p] + F[k + 1][p]) / 3; if (v > after) { after = v; peakF = k; } }
        const before = avg(p, t - 6, t - 1), rise = after - before;
        if (after < P.level) continue;
        const pv = active.get(p);
        if (pv && t - pv.startF < 10) continue; /* same pitch picked up again inside 0.12 s: the same attack */
        /* a string still ringing from before counts again only with a clear rise or a strong onset */
        if (before >= P.sustain && !(rise >= P.rise || on >= P.onRe)) continue;
        cand.push({ p, on, after, rise, peakF, s: on * 0.6 + after * 0.4 + Math.max(0, rise) * 0.4 });
      }
      if (!cand.length) return;
      const mx = Math.max(...cand.map(c => c.s));
      let keep = cand.filter(c => c.s >= mx * P.relMax);
      /* overtones: octave, twelfth, two octaves above a stronger new note */
      keep = keep.filter(c => !keep.some(b => b !== c && [12, 19, 24, 28].includes(c.p - b.p) && c.s < b.s * P.overtone && c.rise < b.rise + 0.15));
      /* semitone neighbours: often a detuned string split over two pitches */
      keep = keep.filter(c => !keep.some(b => b !== c && Math.abs(c.p - b.p) === 1 && c.s < b.s * P.neighbour));
      keep.sort((a, b) => b.s - a.s); keep = keep.slice(0, P.maxPoly);
      keep.forEach(c => {
        const prev = active.get(c.p);
        if (prev && prev.endF > t) prev.endF = t; /* re-picked: close the earlier note */
        const e = end(c.p, Math.max(t, c.peakF - 2));
        const note = { startF: t, endF: e, p: c.p + 21, on: c.on, amp: c.after, rise: c.rise, attack: A.v, soft: !!A.soft };
        active.set(c.p, note); notes.push(note);
      });
      void nextA;
    });
    /* slides pass through the frets in between: a short note a semitone from the next one,
       or a semitone pair at one attack where one dies at once, is the slide, not a played note */
    if (P.glide) {
      notes.sort((a, b) => a.startF - b.startF || a.p - b.p);
      const drop = new Set(), G = Math.round(0.16 * FPS);
      notes.forEach((x, i) => {
        for (let j = i + 1; j < notes.length && notes[j].startF - x.startF <= G; j++) {
          const y = notes[j];
          if (Math.abs(y.p - x.p) !== 1 || drop.has(y)) continue;
          const dx = x.endF - x.startF, dy = y.endF - y.startF;
          if (y.startF === x.startF) { if (Math.min(dx, dy) < 0.25 * FPS) drop.add(dx < dy ? x : y); }
          else if (dx < G && y.startF - x.startF < G) drop.add(x);
        }
      });
      for (let i = notes.length - 1; i >= 0; i--) if (drop.has(notes[i])) notes.splice(i, 1);
    }
    /* contour: pitch in thirds of a semitone, relative to the note, per frame */
    const out = [];
    notes.forEach(N => {
      const d = (N.endF - N.startF) / FPS;
      if (d < P.minDur) return;
      const b = 3 * (N.p - 21) + 1, bends = [];
      for (let t = N.startF; t < N.endF; t++) {
        const c = C[t]; let k = 0, best = -1;
        for (let j = -6; j <= 6; j++) { const i = b + j; if (i < 0 || i >= 264) continue; const g = Math.exp(-j * j / 50); if (c[i] * g > best) { best = c[i] * g; k = j; } }
        bends.push(k);
      }
      out.push({ startTimeSeconds: N.startF / FPS, durationSeconds: d, pitchMidi: N.p, amplitude: Math.min(1, N.amp), onsetProb: N.on, pitchBends: bends, attack: N.attack, soft: N.soft, rise: N.rise });
    });
    out.sort((a, b) => a.startTimeSeconds - b.startTimeSeconds || a.pitchMidi - b.pitchMidi);
    return out;
  }

  /* ---------- scoring a take against what was asked for ---------- */
  /* ref and det: arrays of {t, p}. Timing in a take is the player's own, so match by order:
     group into attacks, align the two sequences, count pitches that agree. */
  function groups(list, gap) {
    const s = list.slice().sort((a, b) => a.t - b.t), g = [];
    s.forEach(x => { const l = g[g.length - 1]; if (l && x.t - l.t0 < gap) { l.ps.push(x.p); l.items.push(x); } else g.push({ t0: x.t, ps: [x.p], items: [x] }); });
    return g;
  }
  function score(ref, det, opt) {
    opt = opt || {};
    const R = groups(ref, opt.refGap || 0.09), D = groups(det, opt.detGap || 0.09);
    const inter = (a, b) => { const m = b.slice(); let k = 0; a.forEach(p => { const i = m.indexOf(p); if (i >= 0) { k++; m.splice(i, 1); } }); return k; };
    const nR = R.length, nD = D.length;
    /* tempo-free alignment: cost of skipping a ref group = its notes missed, of skipping a det group = its notes extra */
    const M = Array.from({ length: nR + 1 }, () => new Float64Array(nD + 1));
    const B = Array.from({ length: nR + 1 }, () => new Int8Array(nD + 1));
    for (let i = 1; i <= nR; i++) { M[i][0] = M[i - 1][0] + R[i - 1].ps.length; B[i][0] = 1; }
    for (let j = 1; j <= nD; j++) { M[0][j] = M[0][j - 1] + D[j - 1].ps.length; B[0][j] = 2; }
    for (let i = 1; i <= nR; i++) for (let j = 1; j <= nD; j++) {
      const k = inter(R[i - 1].ps, D[j - 1].ps);
      const sub = k ? M[i - 1][j - 1] + R[i - 1].ps.length + D[j - 1].ps.length - 2 * k : Infinity;
      const del = M[i - 1][j] + R[i - 1].ps.length, ins = M[i][j - 1] + D[j - 1].ps.length;
      if (sub <= del && sub <= ins) { M[i][j] = sub; B[i][j] = 0; } else if (del <= ins) { M[i][j] = del; B[i][j] = 1; } else { M[i][j] = ins; B[i][j] = 2; }
    }
    let i = nR, j = nD, tp = 0; const pairs = [];
    while (i > 0 || j > 0) {
      const b = B[i][j];
      if (i > 0 && j > 0 && b === 0) { const k = inter(R[i - 1].ps, D[j - 1].ps); tp += k; pairs.unshift([i - 1, j - 1, k]); i--; j--; }
      else if (i > 0 && (j === 0 || b === 1)) { pairs.unshift([i - 1, null, 0]); i--; }
      else { pairs.unshift([null, j - 1, 0]); j--; }
    }
    const nr = ref.length, nd = det.length;
    const prec = nd ? tp / nd : 0, rec = nr ? tp / nr : 0, f1 = prec + rec ? 2 * prec * rec / (prec + rec) : 0;
    return { tp, extra: nd - tp, missed: nr - tp, prec, rec, f1, pairs, R, D };
  }

  /* ---------- automatic tuning of settings over several takes ---------- */
  const SEARCH = {
    fluxPeak: [0.03, 0.04, 0.06, 0.08, 0.11, 0.15],
    fluxRel: [1.2, 1.5, 2, 2.6],
    onNew: [0.3, 0.36, 0.42, 0.48, 0.55, 0.62, 0.7],
    onStrong: [0.7, 0.8, 0.9, 1.01],
    rise: [0, 0.04, 0.08, 0.12, 0.18, 0.25],
    onRe: [0.45, 0.55, 0.6, 0.7, 0.8, 1.01],
    sustain: [0.2, 0.25, 0.3, 0.38],
    overtone: [0, 0.3, 0.5, 0.6, 0.75, 0.9, 1.1],
    neighbour: [0.5, 0.7, 0.9, 1.1],
    relMax: [0.2, 0.3, 0.45, 0.6, 0.75],
    merge: [3, 5, 8, 11],
    onWin: [3, 6, 10, 14],
    aftWin: [5, 10, 18, 26],
    level: [0.2, 0.25, 0.3, 0.38, 0.46],
    glide: [0, 1],
    minDur: [0.04, 0.06, 0.1, 0.14, 0.2]
  };
  /* takes: [{an, onset, ref:[{t,p}], lo, hi}] ; returns best settings and the score before and after */
  function tune(takes, start, onStep) {
    const total = P => { let tp = 0, nd = 0, nr = 0; takes.forEach(k => { const det = decode(k.an, k.onset, P, k.lo, k.hi).map(x => ({ t: x.startTimeSeconds, p: x.pitchMidi })); const s = score(k.ref, det); tp += s.tp; nd += det.length; nr += k.ref.length; }); const pr = nd ? tp / nd : 0, rc = nr ? tp / nr : 0; return pr + rc ? 2 * pr * rc / (pr + rc) : 0; };
    let best = params(start), bestS = total(best);
    const first = bestS;
    for (let round = 0; round < 3; round++) {
      let improved = false;
      for (const key of Object.keys(SEARCH)) {
        for (const v of SEARCH[key]) {
          if (v === best[key]) continue;
          const P = Object.assign({}, best, { [key]: v }), s = total(P);
          if (s > bestS + 1e-6) { best = P; bestS = s; improved = true; }
        }
        onStep && onStep(round, key, bestS);
      }
      if (!improved) break;
    }
    return { params: best, before: first, after: bestS };
  }

  /* ---------- pitch correction: read the audio slower or faster by rate (cubic interpolation) ---------- */
  function shiftPitch(x, rate) {
    const n = Math.floor((x.length - 3) / rate), y = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const pos = i * rate, k = Math.floor(pos), f = pos - k;
      const a = x[k - 1] || 0, b = x[k], c = x[k + 1], d = x[k + 2];
      y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
    }
    return y;
  }

  /* settings for one run: calibrated profile (or defaults), then the kind of playing, then detail */
  const PROFILE_V = 2;
  function settingsFor(profile, mode, sens) {
    const ok = profile && profile.v === PROFILE_V;
    let P;
    if (ok && profile.modes && profile.modes[mode]) P = params(profile.modes[mode]);
    else if (ok && profile.params) P = Object.assign(params(profile.params), MODES[mode] || {});
    else P = Object.assign(params(), MODES[mode] || {});
    const d = SENS[sens] || {};
    Object.keys(d).forEach(k => { P[k] = Math.max(0, P[k] + d[k]); });
    return P;
  }

  /* learn from takes: settings for all takes, then for each kind of playing on its own takes */
  function learn(takes, onStep) {
    const g = tune(takes, null, onStep);
    const modes = {}, groups = {};
    takes.forEach(k => { (groups[k.mode || 'mixed'] = groups[k.mode || 'mixed'] || []).push(k); });
    Object.keys(groups).forEach(m => {
      const a = tune(groups[m], g.params, onStep), b = tune(groups[m], settingsFor(null, m, 'mid'), onStep);
      modes[m] = (b.after > a.after ? b : a).params;
    });
    const total = pick => { let tp = 0, nd = 0, nr = 0; takes.forEach(k => { const P = pick(k); const det = decode(k.an, k.onset, P, k.lo, k.hi).map(x => ({ t: x.startTimeSeconds, p: x.pitchMidi })); const s = score(k.ref, det); tp += s.tp; nd += det.length; nr += k.ref.length; }); const pr = nd ? tp / nd : 0, rc = nr ? tp / nr : 0; return pr + rc ? 2 * pr * rc / (pr + rc) : 0; };
    const before = total(k => settingsFor(null, k.mode, 'mid'));
    const after = total(k => modes[k.mode || 'mixed']);
    return { v: PROFILE_V, params: g.params, modes, before, after };
  }

  /* compact storage of the model output: bytes 0-255, base64 */
  function pack(an, onset) {
    const n = an.frames.length, W = 88 + 88 + 264 + 1, u = new Uint8Array(n * W);
    for (let t = 0; t < n; t++) {
      const o = t * W;
      for (let p = 0; p < 88; p++) { u[o + p] = Math.round(an.frames[t][p] * 255); u[o + 88 + p] = Math.round(an.onsets[t][p] * 255); }
      for (let b = 0; b < 264; b++) u[o + 176 + b] = Math.round(an.contours[t][b] * 255);
      u[o + 440] = Math.round(Math.min(1, onset.flux[t]) * 255);
    }
    let bin = ''; for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return { v: 1, n, w: W, b64: btoa(bin) };
  }
  function unpack(j) {
    const bin = atob(j.b64), W = j.w, n = j.n, frames = [], onsets = [], contours = [], flux = new Float32Array(n);
    const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    for (let t = 0; t < n; t++) {
      const o = t * W, f = new Float32Array(88), on = new Float32Array(88), c = new Float32Array(264);
      for (let p = 0; p < 88; p++) { f[p] = u[o + p] / 255; on[p] = u[o + 88 + p] / 255; }
      for (let b = 0; b < 264; b++) c[b] = u[o + 176 + b] / 255;
      frames.push(f); onsets.push(on); contours.push(c); flux[t] = u[o + 440] / 255;
    }
    return { an: { frames, onsets, contours }, onset: { flux } };
  }

  root.GLListen = { FPS, PROFILE_V, onsetCurve, tuningCents, decode, score, tune, learn, params, settingsFor, shiftPitch, pack, unpack, DEFAULTS, MODES, SENS, SEARCH };
})(typeof window !== 'undefined' ? window : globalThis);
