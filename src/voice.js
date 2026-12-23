'use strict';
// Speech to text. The only thing sent is the recording; the only thing that comes back is text.
const ENV = process.env.PERCH_VOICE_API; // test server
const PROVIDERS = { gemini: 'Google Gemini', openai: 'OpenAI' };
const guess = key => /^sk-/.test(key) ? 'openai' : 'gemini';

async function transcribe({ provider, key, audio, mime, words = [] }) {
  const terms = [...new Set(words.map(w => w.trim()).filter(Boolean))].slice(0, 200);
  let url, init;
  if (provider === 'openai') {
    const f = new FormData();
    f.append('file', new Blob([audio], { type: mime }), /wav/.test(mime) ? 'speech.wav' : 'speech.webm'); f.append('model', 'gpt-transcribe');
    const kw = terms.map(t => t.replace(/[<>\r\n]/g, ' ')); if (kw.length) f.append('keywords', kw.join('\n'));
    url = (ENV || 'https://api.openai.com') + '/v1/audio/transcriptions'; init = { headers: { authorization: 'Bearer ' + key }, body: f };
  } else {
    url = (ENV || 'https://generativelanguage.googleapis.com') + '/v1beta/interactions';
    init = { headers: { 'x-goog-api-key': key, 'content-type': 'application/json' }, body: JSON.stringify({
      model: 'gemini-transcribe-1', store: false, input: [{ type: 'audio', data: Buffer.from(audio).toString('base64'), mime_type: mime }],
      generation_config: { transcription_config: { mode: 'smart', ...(terms.length ? { custom_vocabulary: terms } : {}) } } }) };
  }
  let r; try { r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(90000), ...init }); }
  catch (e) { throw new Error(e.name === 'TimeoutError' ? `${PROVIDERS[provider]} took too long to answer.` : `Could not reach ${PROVIDERS[provider]}. Check your internet.`); }
  const body = await r.text(); let j = {}; try { j = JSON.parse(body); } catch { }
  if (!r.ok) {
    const code = (j.error && (j.error.code || j.error.type)) || '';
    if (/insufficient_quota|billing/i.test(code)) throw new Error(`Your ${PROVIDERS[provider]} account has no API credit. ChatGPT Plus does not include it.`);
    if (r.status === 403 && /scope|permission/i.test((j.error && j.error.message) || '')) throw new Error(`This ${PROVIDERS[provider]} key is not allowed to use audio.`);
    const m = (j.error && j.error.message) || (Array.isArray(j) && j[0] && j[0].error && j[0].error.message) || '';
    if (r.status === 401 || r.status === 403 || /api key/i.test(m)) throw new Error(`${PROVIDERS[provider]} did not accept the key. Check it in Settings.`);
    if (r.status === 429) throw new Error(`Your ${PROVIDERS[provider]} limit is reached. Wait a little and retry.`);
    throw new Error(`${PROVIDERS[provider]}: ${(m || 'error ' + r.status).slice(0, 120)}`);
  }
  const text = provider === 'openai' ? j.text : (j.steps || []).filter(s => s.type === 'model_output').flatMap(s => s.content || []).filter(c => c.type === 'text').map(c => c.text).join('') || j.output_text;
  return String(text || '').trim();
}
module.exports = { transcribe, guess, PROVIDERS };
