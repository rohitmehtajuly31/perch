document.querySelectorAll('.go').forEach(b => b.onclick = () => { perch.call('hideMenu'); perch.call(b.dataset.c, ...(b.dataset.a ? [b.dataset.a] : [])); });
perch.on('open', async () => { document.querySelector('#words').hidden = !(await perch.call('lastWords')); const n = (await perch.call('clip')).items.length; document.querySelector('#cb span').textContent = n ? `Clipboard (${n})` : 'Clipboard'; });
addEventListener('keydown', e => { if (e.key === 'Escape') perch.call('hideMenu'); });
