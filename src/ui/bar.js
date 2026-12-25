const $ = s => document.querySelector(s), T = $('#t'); let timer, m = { copy: false, talk: 'idle' };
const names = { voice: () => m.talk === 'listening' ? 'Finish speaking' : 'Voice typing', copy: () => m.copy ? 'Stop copying' : 'Copy images', snip: () => 'Screenshot', brief: () => 'Brief with pins', board: () => 'Whiteboard', more: () => 'More' };
const does = { voice: 'talkMode', copy: 'copyMode', snip: 'startSnip', brief: 'openBrief', board: 'openBoard', more: 'openMenu' };
const later = ms => { clearTimeout(timer); timer = setTimeout(() => perch.call('hideBar'), ms); };
const show = v => { m = v; $('#voice').classList.toggle('on', m.talk !== 'idle'); $('#copy').classList.toggle('on', m.copy); };
for (const id in does) {
  const b = $('#' + id);
  b.onclick = () => { T.style.visibility = 'hidden'; perch.call(does[id]); };
  b.onpointerenter = () => { T.textContent = names[id](); T.style.top = b.offsetTop + 7 + 'px'; T.style.visibility = 'visible'; };
  b.onpointerleave = () => { T.style.visibility = 'hidden'; };
}
document.documentElement.addEventListener('pointerenter', () => clearTimeout(timer));
document.documentElement.addEventListener('pointerleave', () => later(700));
perch.on('open', v => { document.body.classList.toggle('left', !v.right); T.style.visibility = 'hidden'; show(v); later(3500); });
perch.on('mode', show);
