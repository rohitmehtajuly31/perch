const $ = s => document.querySelector(s), bars = [...document.querySelectorAll('#lv i')];
let rec = null, stream = null, ctx = null, chunks = [], peak = 0, began = 0, stopAt, hide, run = 0, state = '';
// While listening the pill is tiny: cancel, sound level, finish. Text appears only when something needs saying.
const small = how => { $('#p').className = how; for (const id of ['#no', '#tidy', '#ok']) $(id).hidden = how !== 'live'; $('#lv').hidden = false; for (const id of ['#t', '#a', '#b']) $(id).hidden = true; };
$('#no').onclick = () => perch.call('voiceCancel'); $('#ok').onclick = () => perch.call('voiceStop'); $('#tidy').onclick = () => perch.call('voiceTidy');
const say = (t, a, fa, b, fb) => { $('#p').className = 'msg'; for (const id of ['#no', '#tidy', '#ok', '#lv']) $(id).hidden = true; $('#t').hidden = false; $('#t').textContent = t; for (const [id, l, f] of [['#a', a, fa], ['#b', b, fb]]) { $(id).hidden = !l; $(id).textContent = l || ''; $(id).onclick = f; } };
function release() { clearTimeout(stopAt); if (stream) stream.getTracks().forEach(t => t.stop()); if (ctx) ctx.close(); stream = ctx = rec = null; }
// The free engine reads 16 kHz WAV
const toWav = async b => wavOf((await new OfflineAudioContext(1, 1, 16000).decodeAudioData(b)).getChannelData(0));
function wavOf(a) {
  const out = new DataView(new ArrayBuffer(44 + a.length * 2));
  const s = (o, t) => [...t].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  s(0, 'RIFF'); out.setUint32(4, 36 + a.length * 2, true); s(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, 16000, true); out.setUint32(28, 32000, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); s(36, 'data'); out.setUint32(40, a.length * 2, true);
  let top = 0; for (const v of a) top = Math.max(top, Math.abs(v));
  const gain = top > 0 && top < .5 ? Math.min(20, .7 / top) : 1; // lift a quiet microphone
  a.forEach((v, i) => out.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v * gain)) * 32767, true));
  return new Uint8Array(out.buffer);
}
// Live typing: the speech is cut at each pause and every sentence is sent on its own, so the words appear while the person is still talking
let liveOn = false, seg = [], voiced = 0, still = 0, heard = [];
const loudest = b => { let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); return m; };
function pcm(b) {
  const m = loudest(b);
  // A fixed level misses pauses in a noisy room, so quiet is judged against the last 8 seconds
  heard.push(m); if (heard.length > 32) heard.shift();
  const quiet = Math.max(.02, Math.min(Math.min(...heard) * 2.5, Math.max(...heard) * .3));
  seg.push(b); if (m > quiet) { voiced++; still = 0; } else { still++; if (!voiced && seg.length > 2) seg.shift(); }
  if (voiced < 2) return;
  // A half-second pause ends a part. After 8 seconds of talking, any short gap does
  if (still >= 2 || (still && seg.length >= 32)) return cut(false);
  if (seg.length < 40) return;
  // No gap in 10 seconds: split at the softest moment of the last 2, and keep what follows for the next part
  const tail = seg.slice(-8).map(loudest), rest = seg.splice(seg.length - 7 + tail.indexOf(Math.min(...tail)));
  cut(false); seg = rest; voiced = rest.filter(x => loudest(x) > quiet).length;
}
function cut(last) {
  const a = seg, v = voiced; seg = []; voiced = 0; still = 0;
  if (v < 1) return last ? perch.call('voicePart', null, true) : 0;
  const f = new Float32Array(a.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of a) { f.set(x, o); o += x.length; }
  perch.call('voicePart', wavOf(f), last);
}
const fake = { state: 'recording', start() { }, stop() { cut(true); release(); } };
async function listen(live) {
  const me = ++run; chunks = []; liveOn = !!live; seg = []; heard = []; voiced = still = 0; peak = 0; small('live');
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, noiseSuppression: true, echoCancellation: true, autoGainControl: true } }); }
  catch (e) { if (me === run) perch.call('voiceFailed', e.name === 'NotFoundError' ? 'No microphone was found.' : 'Windows blocked the microphone. Allow it under Settings, Privacy, Microphone.'); return; }
  if (me !== run) return s.getTracks().forEach(t => t.stop());
  if (state !== 'listening') { s.getTracks().forEach(t => t.stop()); return perch.call('voiceFailed', 'That was too short. Hold Caps Lock while you speak.'); }
  stream = s; ctx = new AudioContext(liveOn ? { sampleRate: 16000 } : {}); const an = ctx.createAnalyser(); an.fftSize = 512; const src = ctx.createMediaStreamSource(s); src.connect(an);
  if (liveOn) { const node = ctx.createScriptProcessor(4096, 1, 1); src.connect(node); node.connect(ctx.destination); node.onaudioprocess = e => pcm(new Float32Array(e.inputBuffer.getChannelData(0))); }
  const d = new Float32Array(512), r = rec = liveOn ? fake : new MediaRecorder(s, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 32000 });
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
  if (v.state === 'listening') return listen(v.live);
  if (v.state === 'cancel') { run++; return release(); }
  if (v.state === 'writing') { small('busy'); bars.forEach(b => b.style.height = ''); if (rec && rec.state !== 'inactive') rec.stop(); }
  else { run++; release(); say(v.text, v.state === 'retry' ? 'Retry' : '', () => perch.call('voiceRetry'), 'Close', () => perch.call('voiceHide')); hide = setTimeout(() => perch.call('voiceHide'), v.state === 'retry' ? 60000 : 6000); }
});
perch.on('typed', () => { $('#tidy').hidden = true; }); // words are already in the box, so they can no longer be tidied
