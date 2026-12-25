const b = document.getElementById('b'); let down = null, moved = false, since = 0;
b.addEventListener('pointerdown', e => { if (e.button) return; b.setPointerCapture(e.pointerId); down = [e.screenX, e.screenY]; moved = false; since = Date.now(); });
b.addEventListener('pointermove', e => {
  if (!down) return;
  if (!moved && Math.hypot(e.screenX - down[0], e.screenY - down[1]) > 9) { moved = true; perch.call('dragStart'); }
  if (moved) perch.call('dragMove');
});
b.addEventListener('pointerup', () => { if (!down) return; down = null; if (moved) perch.call('dragEnd'); if (!moved || Date.now() - since < 250) perch.call('pillClick'); }); // a quick press is a click, even if the hand slipped
b.addEventListener('pointercancel', () => { if (down && moved) perch.call('dragEnd'); down = null; });
let over; b.addEventListener('pointerenter', () => { over = setTimeout(() => { if (!down) perch.call('hoverBar'); }, 180); }); b.addEventListener('pointerleave', () => clearTimeout(over));
perch.on('side', right => document.body.classList.toggle('left', !right));
perch.on('mode', m => b.classList.toggle('on', m.copy || m.talk !== 'idle'));
