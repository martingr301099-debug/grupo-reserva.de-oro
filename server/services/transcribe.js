import 'dotenv/config';
import OpenAI from 'openai';
import { toFile } from 'openai/uploads';

const provider = (process.env.TRANSCRIBE_PROVIDER || 'openai').toLowerCase();

function buildClient() {
  if (provider === 'groq') {
    return new OpenAI({
      apiKey: process.env.GROQ_API_KEY,
      baseURL: 'https://api.groq.com/openai/v1',
    });
  }
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
}

function modelName() {
  return provider === 'groq'
    ? (process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3')
    : (process.env.OPENAI_WHISPER_MODEL || 'whisper-1');
}

/**
 * Descarga el audio de Twilio (media URL protegido por basic auth) y lo devuelve
 * como Buffer + content-type.
 */
export async function downloadTwilioMedia(mediaUrl) {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error('Twilio credentials missing');

  const auth = 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64');
  const res = await fetch(mediaUrl, { headers: { Authorization: auth } });
  if (!res.ok) throw new Error(`twilio media fetch ${res.status}`);
  const contentType = res.headers.get('content-type') || 'audio/ogg';
  const buf = Buffer.from(await res.arrayBuffer());
  return { buffer: buf, contentType };
}

function extFromContentType(ct) {
  if (!ct) return 'ogg';
  if (ct.includes('ogg'))  return 'ogg';
  if (ct.includes('mpeg')) return 'mp3';
  if (ct.includes('mp4'))  return 'm4a';
  if (ct.includes('wav'))  return 'wav';
  if (ct.includes('webm')) return 'webm';
  return 'ogg';
}

/**
 * Transcribe audio a texto usando Whisper (OpenAI o Groq).
 * Espera que el audio venga de WhatsApp (usualmente audio/ogg opus).
 */
export async function transcribeAudio({ buffer, contentType, language = 'es' }) {
  const client = buildClient();
  const ext = extFromContentType(contentType);
  const file = await toFile(buffer, `audio.${ext}`, { type: contentType });

  const r = await client.audio.transcriptions.create({
    model: modelName(),
    file,
    language,
    response_format: 'text',
  });
  // openai-node devuelve string cuando response_format es "text"
  return typeof r === 'string' ? r : (r.text ?? '');
}
