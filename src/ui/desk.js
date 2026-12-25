const $ = s => document.querySelector(s), M = $('#m');
const h = (tag, props, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props || {})) k in e && k !== 'list' ? e[k] = v : e.setAttribute(k, v); e.append(...kids.flat(Infinity).filter(x => x !== null && x !== undefined && x !== false)); return e; };
const hm = m => m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`, n = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : String(v);
const nice = d => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
let tab = '', S, date = null, making = false;
document.querySelectorAll('nav button').forEach(b => b.onclick = () => go(b.dataset.t));
async function go(t) { const [a, d] = (t || 'report').split(':'); if (a !== tab) M.scrollTop = 0; tab = a; if (d) date = d; document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.t === a)); S = await perch.call('settings'); await ({ report, projects, settings }[a] || report)(); }
perch.on('tab', go); perch.on('reports', () => tab === 'report' && go('report'));
const show = (...k) => M.replaceChildren(h('section', {}, ...k));

async function report() {
  const today = await perch.call('today_date'), dates = await perch.call('reports');
  if (!dates.includes(today)) dates.unshift(today); if (!date || !dates.includes(date)) date = dates[0];
  const pick = h('select', { ariaLabel: 'Report date', onchange: () => { date = pick.value; report(); } }, dates.map(d => h('option', { value: d, selected: d === date }, d === today ? 'Today' : nice(d))));
  const err = h('p', { className: 'err' }), make = h('button', { className: 'main', disabled: making, onclick: async () => {
    making = true; make.disabled = true; make.textContent = S.hasKey ? 'Reading your files…' : 'Working…';
    try { await perch.call('makeReport', date); making = false; report(); } catch (e) { making = false; err.textContent = e.message; make.disabled = false; make.textContent = 'Try again'; }
  } }, making ? 'Working…' : 'Make report now');
  const top = h('div', { className: 'top' }, h('h1', {}, nice(date)), pick, date === today && S.projects.length ? make : null);
  if (!S.projects.length) return show(top, h('p', { className: 'head' }, 'Add the projects you work on, and Perch will report your time, Claude tokens and progress at the end of each day.'), h('button', { className: 'main', onclick: () => go('projects') }, 'Add projects'));
  const r = await perch.call('loadReport', date);
  if (!r) return show(top, err, h('p', { className: 'head' }, `Today's report is written at ${S.reportTime}. You can also make it now and again later.`));
  const max = Math.max(1, ...r.rows.map(x => x.minutes)), t = r.totals, used = v => v.fresh + v.output;
  const lesson = (id, text) => { const b = h('button', { title: 'Adds this line to LESSONS.md in the project folder', onclick: async () => { try { for (const i of [].concat(id)) await perch.call('saveLesson', i, text); b.textContent = 'Saved'; b.disabled = true; } catch (e) { b.textContent = e.message; } } }, [].concat(id).length > 1 ? `Save to ${id.length} projects` : 'Save to project'); return b; };
  const copy = text => { const b = h('button', { onclick: () => { perch.call('copyText', text); b.textContent = 'Copied'; } }, 'Copy'); return b; };
  const prev = r.previous && h('div', { className: 'ask' }, h('p', {}, h('b', {}, 'Your last experiment: '), r.previous.experiment), ...(r.previous.answer ? [h('span', {}, r.previous.answer === 'yes' ? 'You did it' : 'Not done')] : ['yes', 'no'].map(a => h('button', { onclick: async e => { await perch.call('answer', r.previous.date, a); e.target.parentElement.querySelectorAll('button').forEach(b => b.remove()); prev.append(a === 'yes' ? 'You did it' : 'Not done. That is useful to know too.'); } }, a === 'yes' ? 'I did it' : 'Not yet'))));
  show(top, err,
    h('p', { className: 'head text' }, r.ai ? r.ai.headline : `${hm(t.minutes)} on your projects, using ${n(used(t))} new tokens.`),
    r.ai && h('p', { className: 'soft' }, `${hm(t.minutes)} on projects, ${n(used(t))} new tokens, ${n(t.cached)} re-read from cache.`),
    r.aiError && h('p', { className: 'err' }, `The AI review is missing: ${r.aiError}`),
    prev,
    h('table', {}, h('thead', {}, h('tr', {}, ['Project', 'Time', 'New tokens', 'Tasks done', 'MD lines added'].map(x => h('th', {}, x)))),
      h('tbody', {}, r.rows.slice().sort((a, b) => b.minutes - a.minutes).map(p => h('tr', {},
        h('td', { style: 'width:40%' }, p.name, h('span', { className: 'k' }, p.kind === 'long' ? 'Long-term' : 'Current'), p.minutes ? h('div', { className: 'bar', style: `width:${p.minutes / max * 100}%` }) : null),
        h('td', {}, hm(p.minutes)), h('td', {}, n(used(p.tokens)), p.sessions ? h('span', { className: 'k' }, `${p.sessions} session${p.sessions > 1 ? 's' : ''}`) : null),
        h('td', {}, p.md.done + p.md.open ? `${p.md.done} of ${p.md.done + p.md.open}` : 'No checklist'),
        h('td', {}, p.change.since ? String(p.change.lines) : 'Not tracked yet', h('span', { className: 'k' }, `${p.md.fileCount} file${p.md.fileCount === 1 ? '' : 's'}`)))),
        t.other && h('tr', {}, h('td', { className: 'soft' }, 'Claude work not matched to a project'), h('td', {}, hm(t.other.minutes)), h('td', {}, n(used(t.other))), h('td'), h('td')))),
    h('p', { className: 'soft' }, `New tokens are what you sent plus what Claude wrote. Time counts minutes when Claude was working on the project or its window was in front.${t.switches ? ` You switched projects ${t.switches} times.` : ''}`),
    r.ai && [h('h2', {}, 'Where each project stands'), r.ai.projects.map(p => h('div', { className: 'pr text' }, h('h3', {}, p.name), h('dl', {}, [['Progress', p.progress], ['Moved today', p.moved], ['Bottleneck', p.bottleneck], ['Next', p.next], ['MD fix', p.mdFix]].flatMap(([a, b]) => [h('dt', {}, a), h('dd', {}, b)])), h('div', { className: 'row' }, copy(p.mdFix), lesson(p.id, p.mdFix))))],
    r.tips.length ? [h('h2', {}, 'How to make the work run better'), r.tips.slice(0, 8).map(x => h('div', { className: 'tip' }, h('span', { className: 'part' }, x.part), h('div', { className: 'text' }, h('b', {}, x.title), x.projects.length ? h('p', { className: 'soft' }, x.projects.join(', ')) : null, h('p', {}, x.why), h('p', {}, x.fix)), x.ids.length ? lesson(x.ids, x.fix) : h('span')))] : null,
    r.ai && h('div', { className: 'text' }, h('h2', {}, `Lesson: ${r.ai.lesson.concept}`), h('p', {}, r.ai.lesson.seenToday), h('p', {}, h('b', {}, 'Practise: '), r.ai.lesson.practice)),
    r.experiment && h('div', { className: 'try text' }, h('h2', {}, 'Try this tomorrow'), h('p', {}, r.experiment)),
    h('p', { className: 'row', style: 'margin-top:24px' }, r.mdPath && h('button', { onclick: () => perch.call('openPath', r.mdPath) }, 'Show report file'), !S.hasKey && h('span', { className: 'soft' }, 'Add a Claude, GPT or Gemini key in Settings to get a written review of each project.')));
}

function projects() {
  const group = (kind, title, hint) => [h('h2', {}, title), h('p', { className: 'soft' }, hint), ...S.projects.filter(p => p.kind === kind).map(p => h('div', { className: 'item' }, h('div', {}, h('b', {}, p.name), h('div', { className: 'path' }, [...p.folders, ...p.files].join(', '))), h('button', { onclick: () => edit(p) }, 'Edit'))), h('button', { style: 'margin-top:12px', onclick: () => edit({ kind, name: '', folders: [], files: [], keywords: [] }) }, 'Add project')];
  show(h('h1', {}, 'Projects'), group('long', 'Long-term', 'What you are building for the long run.'), group('now', 'Current', 'Client work and short projects.'));
}
function edit(src) {
  const p = structuredClone(src), D = $('#d'), err = h('p', { className: 'err' }), name = h('input', { type: 'text', value: p.name }), kw = h('input', { type: 'text', value: p.keywords.join(', ') }), list = h('div');
  const kind = h('select', {}, h('option', { value: 'long', selected: p.kind === 'long' }, 'Long-term'), h('option', { value: 'now', selected: p.kind === 'now' }, 'Current'));
  const draw = () => list.replaceChildren(...['folders', 'files'].flatMap(k => p[k].map(f => h('div', { className: 'chip' }, h('span', { title: f }, f), h('button', { className: 'quiet', onclick: () => { p[k] = p[k].filter(x => x !== f); draw(); } }, 'Remove')))));
  const add = (k, l) => { p[k] = [...new Set([...p[k], ...l])]; if (!name.value && k === 'folders' && l[0]) name.value = l[0].split('\\').pop(); draw(); };
  let sure = false;
  D.replaceChildren(h('h1', { style: 'font-size:20px' }, p.id ? 'Edit project' : 'Add project'), h('label', {}, 'Folder or MD files'), list,
    h('div', { className: 'row' }, h('button', { onclick: async () => { const f = await perch.call('pickFolder'); if (f) add('folders', [f]); } }, 'Choose folder'), h('button', { onclick: async () => add('files', await perch.call('pickFiles')) }, 'Choose MD files')),
    h('label', {}, 'Name'), name, h('label', {}, 'Type'), kind, h('label', {}, 'Words in window titles'), kw, h('p', { className: 'soft' }, 'Separate with commas, for example the website name. Perch uses these to count time in your browser and other apps.'), err,
    h('div', { className: 'row', style: 'margin-top:18px;justify-content:flex-end' }, p.id && h('button', { className: 'quiet', style: 'margin-right:auto', onclick: async e => { if (!sure) { sure = true; e.target.textContent = 'Remove from Perch? Click again'; return; } S = await perch.call('removeProject', p.id); D.close(); projects(); } }, 'Remove project'), h('button', { onclick: () => D.close() }, 'Cancel'),
      h('button', { className: 'main', onclick: async () => { try { S = await perch.call('saveProject', { ...p, name: name.value, kind: kind.value, keywords: kw.value.split(',') }); D.close(); projects(); } catch (e) { err.textContent = e.message; } } }, 'Save project')));
  draw(); D.showModal();
}

// The big free files are downloaded here, on request
const bars = {};
perch.on('engine', ({ id, f }) => { const b = bars[id]; if (b && b.isConnected) { b.value = f; b.hidden = false; } });
function engineBox() {
  const box = h('div', {}, h('p', { className: 'soft' }, 'Loading...'));
  const draw = list => box.replaceChildren(h('p', { className: 'soft', style: 'margin-top:0' }, 'Perch comes with a small voice that works at once. These bigger files make it better. Each is downloaded once from its original source, checked, and kept on this PC. If it stops, press Download again and it carries on.'),
    ...list.map(x => {
      const bar = bars[x.id] = h('progress', { max: 1, value: 0, hidden: true, style: 'width:100%;margin-top:6px' }), msg = h('p', { className: 'err', hidden: true });
      const btn = h('button', { className: x.have ? '' : 'main', disabled: x.have, onclick: async () => {
        btn.disabled = true; btn.textContent = 'Downloading...'; bar.hidden = false; msg.hidden = true;
        try { draw(await perch.call('engineGet', x.id)); } catch (e) { btn.disabled = false; btn.textContent = 'Try again'; bar.hidden = true; msg.textContent = e.message; msg.hidden = false; }
      } }, x.have ? 'Ready' : x.busy ? 'Downloading...' : 'Download');
      return h('div', { style: 'margin:10px 0' }, h('div', { className: 'row' }, h('span', { style: 'flex:1' }, x.name + ' (' + (x.mb >= 1000 ? (x.mb / 1000).toFixed(1) + ' GB' : x.mb + ' MB') + ')'), btn), bar, msg);
    }));
  perch.call('engineList').then(draw);
  return box;
}
function settings() {
  const f = (t, ...k) => h('div', { className: 'f' }, h('div', {}, t), h('div', {}, ...k)), msg = h('p'), say = (t, c) => { msg.textContent = t; msg.className = c || ''; };
  const set = async p => { S = await perch.call('setSettings', p); }, vmsg = h('p', { className: 'err' }), vkey = h('input', { type: 'password', autocomplete: 'off', style: 'flex:1', placeholder: S.hasVoiceKey ? `${S.hasOwnVoiceKey ? '' : 'Using your saved '}${S.voiceProvider === 'openai' ? 'OpenAI' : 'Gemini'} key${S.hasOwnVoiceKey ? ' is saved' : ''}` : 'Paste a Gemini or OpenAI key' }), P = S.providers.find(p => p.id === S.provider), key = h('input', { type: 'password', 'aria-label': 'API key', placeholder: S.hasKey ? `${P.name} key is saved` : `Paste your ${P.name} key (${P.hint})`, style: 'flex:1', autocomplete: 'off' });
  const check = async () => { say('Checking…'); try { await perch.call('testKey'); say('The key works.', 'ok'); } catch (e) { say(e.message, 'err'); } };
  show(h('h1', {}, 'Settings'), h('div', { style: 'height:16px' }),
    f('AI for reports and diagrams', h('select', { 'aria-label': 'AI service', onchange: async e => { await set({ provider: e.target.value }); settings(); } }, S.providers.map(p => h('option', { value: p.id, selected: p.id === S.provider }, p.name + (p.hasKey ? ' (key saved)' : '')))),
      h('div', { className: 'row', style: 'margin-top:10px' }, key, h('button', { className: 'main', onclick: async () => { if (!key.value.trim()) return say('Paste a key first.', 'err'); try { S = await perch.call('setKey', key.value); settings(); [...M.querySelectorAll('button')].find(b => b.textContent === 'Test').click(); } catch (e) { say(e.message, 'err'); } } }, 'Save key'), S.hasKey && h('button', { onclick: check }, 'Test'), S.hasKey && h('button', { className: 'quiet', onclick: async () => { S = await perch.call('setKey', ''); settings(); } }, 'Remove')), msg,
      h('p', { className: 'soft' }, `Used for the written review and for AI diagrams. Keys are stored encrypted for your Windows account. With a key saved, each daily report sends your project MD files and the day's numbers to ${P.name}, and your account there may be charged. Window titles are never sent.`),
      P.id === 'gemini' && h('p', { className: 'soft' }, "On Gemini's free tier, Google may use what you send, including your MD files, to improve its products.")),
    f('AI model', h('select', { 'aria-label': 'AI model', onchange: e => set({ model: e.target.value }) }, Object.entries(P.models).map(([m, n]) => h('option', { value: m, selected: m === P.model }, n)))),
    f('Tidy speech', h('select', { 'aria-label': 'AI for tidy speech', onchange: e => set({ brain: e.target.value }) }, [['free', 'Free AI on this PC (private, slower)'], ['key', 'My AI key above (faster, better)']].map(([v, t]) => h('option', { value: v, selected: v === (S.brain || 'free') }, t))), h('p', { className: 'soft' }, 'The free AI needs no key or internet. With your own key, your words are sent to that service.')),
    f('Voice engine', h('select', { 'aria-label': 'Voice engine', onchange: async e => { await set({ voiceEngine: e.target.value }); settings(); } }, [['parakeet', 'Parakeet: free, best for English'], ['local', 'Whisper Base: free, many languages'], ['local-accurate', 'Whisper Small: free, many languages, slower'], ...(S.hasVoiceKey ? [['online', `${S.voiceProvider === 'openai' ? 'OpenAI' : 'Gemini'}, with your key`]] : [])].map(([v, t]) => h('option', { value: v, selected: S.voiceLocal ? v === S.voiceEngine : v === 'online' }, t))),
      S.voiceNote && h('p', { className: 'err' }, `Your online service failed last time: ${S.voiceNote} The free engine wrote the words instead.`),
      S.voiceLocal && h('p', { className: 'soft' }, 'Works without a key or internet. Your voice never leaves this PC.' + (S.voiceEngine === 'parakeet' ? ' Parakeet understands English and other European languages. For Hindi and other Indian languages, choose Whisper.' : '')),
      S.voiceEngine.startsWith('local') && h('label', { style: 'display:block;margin:10px 0 4px' }, 'Language'), S.voiceEngine.startsWith('local') && h('select', { 'aria-label': 'Voice language', onchange: e => set({ voiceLang: e.target.value }) }, [['en', 'English'], ['auto', 'Detect automatically (slower)']].map(([v, t]) => h('option', { value: v, selected: v === S.voiceLang }, t)))),
    f('Free voice and AI files', engineBox()),
    f('Online voice key', h('div', { className: 'row' }, vkey, h('button', { className: 'main', onclick: async () => { if (!vkey.value.trim()) return; try { S = await perch.call('setVoiceKey', vkey.value); settings(); } catch (e) { vmsg.textContent = e.message; } } }, 'Save key'), S.hasOwnVoiceKey && h('button', { className: 'quiet', onclick: async () => { S = await perch.call('setVoiceKey', ''); settings(); } }, 'Remove')), vmsg,
      h('p', { className: 'soft' }, 'Optional. Free voice typing needs no key. An OpenAI key needs paid API credit, which ChatGPT Plus does not include. A Gemini key has a free tier, where Google may use your recordings to improve its products. If the online service fails, Perch uses the free engine instead.')),
    f('Voice typing', h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: S.voice, onchange: e => set({ voice: e.target.checked }) }), 'Use Caps Lock to speak'), h('p', { className: 'soft' }, 'Click where you want the text, hold Caps Lock while you speak, then let go. For long talks, tap it once to start and once to finish. Esc cancels. Shift + Caps Lock still switches capitals.'),
      h('label', { style: 'display:block;margin:10px 0 4px' }, 'Names and special words'), h('input', { type: 'text', style: 'width:100%', value: S.voiceWords, placeholder: 'Acme, Kubernetes, Priya', onchange: e => set({ voiceWords: e.target.value }) })),
    f('Daily report time', h('input', { type: 'time', value: S.reportTime, onchange: e => set({ reportTime: e.target.value }) }), h('p', { className: 'soft' }, 'If the PC is off at this time, the report is written when you next open Perch.')),
    f('Track my time', h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: S.track, onchange: e => set({ track: e.target.checked }) }), 'Notice which window is in front'), h('p', { className: 'soft' }, 'Window titles stay on this PC for 60 days. Time in Claude Code is counted from its own logs either way.')),
    f('Start with Windows', h('label', { className: 'row' }, h('input', { type: 'checkbox', checked: S.autostart, onchange: e => set({ autostart: e.target.checked }) }), 'Open Perch when I sign in'), h('p', { className: 'soft' }, 'Turn this on to get a report every day.')),
    f('Save folder', h('div', { className: 'path' }, S.folder), h('div', { className: 'row', style: 'margin-top:8px' }, h('button', { onclick: async () => { if (await perch.call('pickFolder', 'save')) { S = await perch.call('settings'); settings(); } } }, 'Change folder')), h('p', { className: 'soft' }, 'Pictures you save and your reports go here.')));
}
go(location.hash.slice(1));
