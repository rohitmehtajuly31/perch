const $ = s => document.querySelector(s), bars = [...document.querySelectorAll('#lv i')];
let rec = null, stream = null, ctx = null, chunks = [], peak = 0, began = 0, stopAt, hide, run = 0, state = '';
// While listening the pill is tiny: cancel, sound level, finish. Text appears only when something needs saying.
const small = how => { $('#p').className = how; for (const id of ['#no', '#tidy', '#ok']) $(id).hidden = how !== 'live'; $('#lv').hidden = false; for (const id of ['#t', '#a', '#b']) $(id).hidden = true; };
$('#no').onclick = () => perch.call('voiceCancel'); $('#ok').onclick = () => perch.call('voiceStop'); $('#tidy').onclick = () => perch.call('voiceTidy');
const say = (t, a, fa, b, fb) => { $('#p').className = 'msg'; for (const id of ['#no', '#tidy', '#ok', '#lv']) $(id).hidden = true; $('#t').hidden = false; $('#t').textContent = t; for (const [id, l, f] of [['#a', a, fa], ['#b', b, fb]]) { $(id).hidden = !l; $(id).textContent = l || ''; $(id).onclick = f; } };
function release() { clearTimeout(stopAt); if (stream) stream.getTracks().forEach(t => t.stop()); if (ctx) ctx.close(); stream = ctx = rec = null; }
// The free engine reads 16 kHz WAV
async function toWav(b) {
  const a = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(b)).getChannelData(0), out = new DataView(new ArrayBuffer(44 + a.length * 2));
  const s = (o, t) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); out.setUint32(4, 36 + a.length * 2, true); s(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); s(36, 'data'); out.setUint32(40, a.length * 2, true);
  let top = 0; for (const v of a) top = Math.max(top, Math.abs(v));
  const gain = top > 0 && top < .5 ? Math.min(20, .7 / top) : 1; // lift a quiet microphone
  a.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * gain)) * 32767, true));
  return new Uint8Array(out.buffer);
}
async function listen() {
  const me = ++run; chunks = []; peak = 0; small('live');
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true } }); }
  catch (e) { if (me === run) perch.call('voiceFailed', e.name === 'NotFoundError' ? 'No microphone was found.' : 'Windows blocked the microphone. Allow it under Settings, Privacy, Microphone.'); return; }
  if (me !== run) return s.getTracks().forEach(t => t.stop());
  if (state !== 'listening') { s.getTracks().forEach(t => t.stop()); return perch.call('voiceFailed', 'That was too short. Hold Caps Lock while you speak.'); }
  stream = s; ctx = new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 512; ctx.createMediaStreamSource(s).connect(an);
  const d = new Float32Array(512), r = rec = new MediaRecorder(s, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 32000 });
  r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
  r.onstop = async () => {
    if (me !== run) return; const long = Date.now() - began; release();
    if (long < 400) return perch.call('voiceFailed', 'That was too short. Hold Caps Lock while you speak.');
    if (peak < .008) return perch.call('voiceFailed', 'The microphone was silent. Check that it is on.');
    try { const b = await new Blob(chunks).arrayBuffer(); perch.call('voiceAudio', new Uint8Array(b), 'audio/webm', await toWav(b.slice(0)), peak); }
    catch { perch.call('voiceFailed', 'The recording could not be read. Try again.'); }
  };
  r.start(1000); began = Date.now(); stopAt = setTimeout(() => perch.call('voiceStop'), 10 * 60e3);
  const hist = [0, 0, 0, 0, 0]; let n = 0;
  const tick = () => { if (rec !== r) return; an.getFloatTimeDomainData(d); let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); peak = Math.max(peak, m); if (++n % 4 === 0) { hist.shift(); hist.push(m); bars.forEach((b, i) => b.style.height = 3 + Math.min(13, hist[i] * 36) + 'px'); } requestAnimationFrame(tick); }; tick();
}
perch.on('state', v => {
  clearTimeout(hide); state = v.state;
  if (v.state === 'listening') return listen();
  if (v.state === 'cancel') { run++; return release(); }
  if (v.state === 'writing') { small('busy'); bars.forEach(b => b.style.height = ''); if (rec && rec.state !== 'inactive') rec.stop(); }
  else { run++; release(); say(v.text, v.state === 'retry' ? 'Retry' : '', () => perch.call('voiceRetry'), 'Close', () => perch.call('voiceHide')); hide = setTimeout(() => perch.call('voiceHide'), v.state === 'retry' ? 60000 : 6000); }
});
