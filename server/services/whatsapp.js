import 'dotenv/config';
import twilio from 'twilio';

const sid = process.env.TWILIO_ACCOUNT_SID;
const token = process.env.TWILIO_AUTH_TOKEN;
const from = process.env.TWILIO_WHATSAPP_FROM;

let client = null;
function getClient() {
  if (client) return client;
  if (!sid || !token) return null;
  client = twilio(sid, token);
  return client;
}

export async function sendWhatsApp(to, body) {
  const c = getClient();
  if (!c || !from) {
    console.warn('[wa] Twilio no configurado, mensaje no enviado:', body);
    return;
  }
  try {
    await c.messages.create({ from, to, body });
  } catch (err) {
    console.error('[wa] error enviando mensaje:', err.message);
  }
}

// Validación de firma Twilio — opcional, recomendada en producción.
// Twilio firma con el URL público completo + params ordenados.
export function validateTwilioSignature(req) {
  if (process.env.NODE_ENV !== 'production') return true;
  const authToken = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.get('X-Twilio-Signature');
  if (!authToken || !signature) return false;
  const url = `${process.env.PUBLIC_BASE_URL}${req.originalUrl}`;
  return twilio.validateRequest(authToken, signature, url, req.body);
}

export function isAllowedFrom(fromNumber) {
  const list = (process.env.WHATSAPP_ALLOWED_FROM || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (list.length === 0) return true;
  return list.includes(fromNumber);
}
