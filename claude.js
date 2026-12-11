/* Guitar notebook: Claude (Haiku) inside the Engine tab.
   Runs in the browser with Ben's own Anthropic API key, which stays in this phone's localStorage only
   (it is not part of settings, so it never goes into a backup file).
   The SDK is bundled in vendor/anthropic-sdk.js and loaded the first time the chat is used. */
{
const G = window.G;
const E = window.GEngine;
const { $, $$, esc } = G;
const KEY_SLOT = 'gl-claude-key';
const MODEL = 'claude-haiku-5-5';

const SYSTEM = `You are the progression coach inside Ben's guitar notebook, a phone web app. Ben writes and judges chord progressions on guitar. You cannot hear audio: his guitar and his ears are the only judge, so you propose, explain and adjust, and he decides.

How shapes are written: six characters from string 6 (lowest) to string 1 (highest), x = muted, 0 = open, a number = fret. When any fret is 10 or more, frets are separated by dots (x.0.11.10.0.0). Shapes are relative to the capo, and names are given for no capo.

The foundation you work from (functional harmony, research of 11 Dec 2026):
- The chords of a major key: I ii iii IV V vi. A sad, in-key loop treats vi as home.
- Jobs: tonic I, vi, iii; predominant IV, ii; dominant V. Classical order: tonic, predominant, dominant, tonic.
- Root motion, strongest first: down a fifth (circle of fifths: vi-ii-V-I), down a third (I-vi-IV-ii), up a step (IV-V), up a fifth (IV-I, plagal), down a step (V-IV, normal in rock), up a third.
- Landings (last chord back to the first): V-I full home; IV-I soft amen; V-vi deceptive (bittersweet); ending on V hangs open; ending on IV floats.
- Sad without borrowed chords: start on vi, use more minor chords (vi, ii, iii), avoid V-I at the end, let the roots or bass fall by step (vi V IV iii), use iii as a wistful stand-in for I, V-iii is a sting (royal road IV V iii vi).
- Proven in-key loops: vi IV I V, vi V IV V (Gotye), vi I V IV (Adele, Hello), vi IV V iii (My Immortal), IV V vi vi (ocean eyes), IV V iii vi (royal road), IV V vi iii, IV ii vi iii (Paramore, Decode), I iii IV IV (What Was I Made For), vi iii IV I, IV I V vi.
- What gives Ben's favourite artists character (Dead Calm, Adrianne Lenker, Black Country New Road, Billie Eilish, Modern Baseball): plain roots with one colour note per chord, III to vi, IV to iv, a held or wrong bass (inversions, drones), iii, no strong V to I.
- Voicing: full chords you can strum across all sounding strings beat thin shapes with a muted string in the middle. Small moves between chords, one voice moving by step, open strings ringing against fretted notes, and a top note that moves like a tune all help.

What Ben has said he wants: chords that sound like a real person wrote the progression, variety (not the same shapes every time), exact changes done exactly ("chord 2, string 3, fret 4" means only that), and no chords from outside the key unless he asks.

How to work:
- Call get_context first in a new conversation, so you know his tuning, key, mood, the loops on screen and his own progressions.
- Use find_chords and check_loop to pick real, playable shapes in his tuning. Never invent a shape without checking it with check_loop.
- To show him something, call add_loop: it puts a playable loop card in the Engine tab. Give each loop a one-line note on why it works.
- To change a loop on screen, use change_loop with his words or your exact instruction.
- Save to My progressions only when Ben asks you to.
- When Ben says what he likes or dislikes, call record_feedback so the engine learns it.

Writing: plain, short and specific, in full sentences. Name chords by shape and name, for example "Bm7 (x20000)". No em dashes as punctuation, no hype words, no emoji, no bold through the text, and no closing summary that repeats what you said.`;

const TOOLS = [
  { name: 'get_context', description: 'The current tuning, key, mood, the loops on the Engine tab (numbered from 1), Ben\'s own saved progressions, and what the engine has learned so far.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'find_chords', description: 'Find playable chord shapes in the current tuning and key for one chord of the key, ranked by how good the engine thinks they sound to Ben. Use roman numerals for the chord.', input_schema: { type: 'object', properties: { numeral: { type: 'string', description: 'I, ii, iii, IV, V or vi (or a borrowed one like bVII, iv)' }, count: { type: 'integer', description: 'How many shapes, 1 to 15' }, max_fret: { type: 'integer', description: 'Highest fret allowed, 0 to 14' }, full_only: { type: 'boolean', description: 'Only strummable shapes with no muted string between sounding strings' } }, required: ['numeral'], additionalProperties: false } },
  { name: 'check_loop', description: 'Check a loop of shapes in the current tuning: chord names, numerals, sounding notes, the theory notes (root moves, cadence) and the engine\'s score. Use it before showing a loop you wrote yourself.', input_schema: { type: 'object', properties: { shapes: { type: 'array', items: { type: 'string' }, description: 'Shapes from string 6 to 1, like x20000' } }, required: ['shapes'], additionalProperties: false } },
  { name: 'add_loop', description: 'Put a loop on the Engine tab as a new card Ben can play, critique and accept.', input_schema: { type: 'object', properties: { shapes: { type: 'array', items: { type: 'string' } }, note: { type: 'string', description: 'One or two sentences on why it works' } }, required: ['shapes', 'note'], additionalProperties: false } },
  { name: 'make_loops', description: 'Ask the engine for new loops in the current tuning and key. They appear on the Engine tab.', input_schema: { type: 'object', properties: { mood: { type: 'string', enum: ['any', 'sad', 'bittersweet', 'dreamy', 'bright', 'dark'] } }, required: ['mood'], additionalProperties: false } },
  { name: 'change_loop', description: 'Change one loop on the Engine tab. The instruction is read by the engine, which does exact edits literally ("chord 2, string 3, fret 4", "chord 1 x20020") and critiques by changing only the chords named.', input_schema: { type: 'object', properties: { loop: { type: 'integer', description: 'Loop number on the Engine tab, from 1' }, instruction: { type: 'string' } }, required: ['loop', 'instruction'], additionalProperties: false } },
  { name: 'record_feedback', description: 'Teach the engine from what Ben said about a loop on the Engine tab.', input_schema: { type: 'object', properties: { loop: { type: 'integer' }, liked: { type: 'boolean' }, reason: { type: 'string' } }, required: ['loop', 'liked', 'reason'], additionalProperties: false } },
  { name: 'save_loop', description: 'Move a loop from the Engine tab into My progressions. Only when Ben asks.', input_schema: { type: 'object', properties: { loop: { type: 'integer' } }, required: ['loop'], additionalProperties: false } },
  { type: 'web_search_20260318', name: 'web_search', max_uses: 3 }
];

let client = null, sdkLoading = null;
const getKey = () => { try { return localStorage.getItem(KEY_SLOT) || ''; } catch (e) { return ''; } };
const setKey = k => { try { if (k) localStorage.setItem(KEY_SLOT, k); else localStorage.removeItem(KEY_SLOT); } catch (e) { /* storage off */ } client = null; };
function loadSdk() {
  if (window.AnthropicSDK) return Promise.resolve(window.AnthropicSDK);
  if (sdkLoading) return sdkLoading;
  sdkLoading = new Promise((ok, bad) => { const s = document.createElement('script'); s.src = 'vendor/anthropic-sdk.js'; s.onload = () => ok(window.AnthropicSDK); s.onerror = () => { sdkLoading = null; bad(new Error('could not load the Claude library')); }; document.head.appendChild(s); });
  return sdkLoading;
}
async function getClient() {
  if (client) return client;
  const A = await loadSdk();
  client = new A({ apiKey: getKey(), dangerouslyAllowBrowser: true });
  return client;
}

/* chat state: the API messages (kept exactly, thinking blocks included) and what the page shows */
const chat = { messages: [], shown: [], busy: false, open: false };

function engineApi() { return G.engineApi && G.engineApi(); }
async function runTool(name, input) {
  const A = engineApi();
  if (!A) return { error: 'The Engine tab is not open.' };
  switch (name) {
    case 'get_context': return A.context();
    case 'find_chords': return A.findChords(input.numeral, input.count || 8, input.max_fret == null ? 14 : input.max_fret, !!input.full_only);
    case 'check_loop': return A.checkLoop(input.shapes);
    case 'add_loop': return A.addLoop(input.shapes, input.note);
    case 'make_loops': return A.makeLoops(input.mood);
    case 'change_loop': return A.changeLoop(input.loop, input.instruction);
    case 'record_feedback': return A.feedback(input.loop, input.liked, input.reason);
    case 'save_loop': return A.saveLoop(input.loop);
    default: return { error: 'unknown tool ' + name };
  }
}
const TOOL_WORDS = { get_context: 'Looking at your tuning and progressions', find_chords: 'Finding chords', check_loop: 'Checking a loop', add_loop: 'Adding a loop to the Engine tab', make_loops: 'Asking the engine for loops', change_loop: 'Changing a loop', record_feedback: 'Teaching the engine', save_loop: 'Saving to My progressions', web_search: 'Searching the web' };

async function send(text) {
  text = (text || '').trim();
  if (!text || chat.busy) return;
  if (!getKey()) { G.toast('Paste your Anthropic API key first.'); return; }
  chat.busy = true;
  chat.messages.push({ role: 'user', content: text });
  chat.shown.push({ who: 'you', text });
  render();
  try {
    const c = await getClient();
    for (let step = 0; step < 12; step++) {
      const res = await c.messages.create({
        model: MODEL, max_tokens: 16000, system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
        tools: TOOLS, messages: chat.messages, output_config: { effort: 'medium' }
      });
      chat.messages.push({ role: 'assistant', content: res.content });
      const said = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
      if (said) chat.shown.push({ who: 'claude', text: said });
      if (res.stop_reason === 'refusal') { chat.shown.push({ who: 'note', text: 'Claude declined to answer that.' }); break; }
      if (res.stop_reason === 'pause_turn') { render(); continue; }
      if (res.stop_reason !== 'tool_use') { if (res.stop_reason === 'max_tokens') chat.shown.push({ who: 'note', text: 'The answer was cut off.' }); break; }
      const calls = res.content.filter(b => b.type === 'tool_use');
      const results = [];
      for (const b of calls) {
        chat.shown.push({ who: 'tool', text: TOOL_WORDS[b.name] || b.name });
        render();
        let out;
        try { out = await runTool(b.name, b.input || {}); } catch (e) { out = { error: e.message }; }
        results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out).slice(0, 20000), is_error: !!(out && out.error) });
      }
      chat.messages.push({ role: 'user', content: results });
      render();
    }
  } catch (e) {
    const A = window.AnthropicSDK;
    let msg = e.message || String(e);
    if (A && e instanceof A.AuthenticationError) msg = 'The API key was refused. Check it and paste it again.';
    else if (A && e instanceof A.RateLimitError) msg = 'Too many requests at once. Wait a moment and try again.';
    else if (A && e instanceof A.APIError) msg = 'The Claude API answered with an error: ' + msg;
    chat.shown.push({ who: 'note', text: msg });
    /* drop an unanswered user turn so the next message starts clean */
    const last = chat.messages[chat.messages.length - 1];
    if (last && last.role === 'user' && typeof last.content === 'string') chat.messages.pop();
  }
  chat.busy = false;
  render();
}

function html() {
  const has = !!getKey();
  const log = chat.shown.slice(-40).map(m => m.who === 'tool' ? `<li class="cl-tool small muted">${esc(m.text)}…</li>` : m.who === 'note' ? `<li class="cl-note small">${esc(m.text)}</li>` : `<li class="cl-${m.who}"><span class="small muted">${m.who === 'you' ? 'You' : 'Claude'}</span><div>${esc(m.text).replace(/\n/g, '<br>')}</div></li>`).join('');
  return `<details class="eg-claude" id="clBox" ${chat.open ? 'open' : ''}><summary>Ask Claude</summary>
    ${has ? '' : `<div class="cl-key"><p class="small">Claude Haiku runs here with your own Anthropic API key. Get one at console.anthropic.com under API keys. It stays on this phone only and is never put in a backup file. Each message costs a fraction of a cent.</p>
      <div class="row gap"><input type="password" id="clKey" placeholder="sk-ant-..." autocomplete="off" spellcheck="false"><button type="button" class="btn sm primary" id="clKeySave">Save key</button></div></div>`}
    ${has ? `<ul class="cl-log" id="clLog">${log || '<li class="small muted">Ask for a loop, a chord, why something works, or tell it what you want changed. It can make loops, change them, find chords in your tuning, and teach the engine.</li>'}</ul>
      ${chat.busy ? '<p class="small muted">Claude is thinking…</p>' : ''}
      <div class="eg-cbox"><textarea id="clIn" data-crit="claude-chat" rows="2" placeholder="For example: give me a sad loop like Doomsday but with a walking bass"></textarea><button type="button" class="btn ghost sm eg-mic" data-mic="claude-chat">Mic</button></div>
      <div class="row gap wrap"><button type="button" class="btn primary sm" id="clSend" ${chat.busy ? 'disabled' : ''}>Send</button><button type="button" class="btn ghost sm" id="clNew">New conversation</button><button type="button" class="btn ghost sm" id="clForget">Remove API key</button></div>` : ''}
  </details>`;
}
function render() {
  const box = $('#clWrap');
  if (!box) return;
  const draft = $('#clIn') ? $('#clIn').value : '';
  box.innerHTML = html();
  if ($('#clIn')) $('#clIn').value = draft;
  bind();
  const lg = $('#clLog'); if (lg) lg.scrollTop = lg.scrollHeight;
}
function bind() {
  const d = $('#clBox'); if (d) d.ontoggle = () => { chat.open = d.open; };
  const ks = $('#clKeySave'); if (ks) ks.onclick = () => { const v = $('#clKey').value.trim(); if (!/^sk-ant-/.test(v)) { G.toast('That does not look like an Anthropic API key (they start with sk-ant-).'); return; } setKey(v); chat.open = true; render(); };
  const sd = $('#clSend'); if (sd) sd.onclick = () => { const ta = $('#clIn'); const v = ta.value; ta.value = ''; if (G.stopSpeech) G.stopSpeech(); send(v); };
  const nw = $('#clNew'); if (nw) nw.onclick = () => { chat.messages = []; chat.shown = []; render(); };
  const fg = $('#clForget'); if (fg) fg.onclick = () => { if (confirm('Remove the API key from this phone?')) { setKey(''); render(); } };
}
G.claudePanel = () => `<div id="clWrap">${html()}</div>`;
G.claudeBind = () => { bind(); const lg = $('#clLog'); if (lg) lg.scrollTop = lg.scrollHeight; };
}
