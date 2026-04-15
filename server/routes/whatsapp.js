import { Router } from 'express';
import { db, pesosToCents } from '../db.js';
import { downloadTwilioMedia, transcribeAudio } from '../services/transcribe.js';
import { parseMensaje } from '../services/parser.js';
import {
  sendWhatsApp,
  validateTwilioSignature,
  isAllowedFrom,
} from '../services/whatsapp.js';

export const whatsappRouter = Router();

// Umbral debajo del cual no aplicamos automáticamente y pedimos confirmación.
const CONFIANZA_MIN = 0.7;

/**
 * Webhook Twilio WhatsApp.
 *
 * Responde TwiML vacío inmediatamente y procesa en background para no
 * bloquear al emisor (Twilio da timeout a los 15s).
 */
whatsappRouter.post('/webhook', async (req, res) => {
  // Responde TwiML vacío al toque.
  res.setHeader('Content-Type', 'text/xml');
  res.send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');

  if (!validateTwilioSignature(req)) {
    console.warn('[wa] firma Twilio inválida, ignorando.');
    return;
  }

  const {
    MessageSid, From, Body, NumMedia,
    MediaUrl0, MediaContentType0,
  } = req.body;

  if (!isAllowedFrom(From)) {
    console.warn(`[wa] remitente no autorizado: ${From}`);
    await sendWhatsApp(From, 'Este número no está autorizado para registrar movimientos.');
    return;
  }

  // Idempotencia: si ya procesamos este SID, no lo repitamos.
  if (MessageSid) {
    const existing = db.prepare('SELECT id FROM mensajes_wa WHERE twilio_sid = ?').get(MessageSid);
    if (existing) return;
  }

  const hasAudio = Number(NumMedia) > 0 && (MediaContentType0 || '').startsWith('audio/');
  const tipoContenido = hasAudio ? 'audio' : 'text';

  const insertMsg = db.prepare(
    `INSERT INTO mensajes_wa (twilio_sid, from_number, tipo_contenido, texto_original, media_url, estado)
     VALUES (?, ?, ?, ?, ?, 'recibido')`
  );
  const mensajeId = insertMsg.run(
    MessageSid ?? null,
    From,
    tipoContenido,
    hasAudio ? null : (Body ?? ''),
    hasAudio ? (MediaUrl0 ?? null) : null,
  ).lastInsertRowid;

  const setEstado = (estado, extra = {}) => {
    const sets = ['estado = ?'];
    const vals = [estado];
    if (extra.texto_original !== undefined) { sets.push('texto_original = ?'); vals.push(extra.texto_original); }
    if (extra.parser_json   !== undefined) { sets.push('parser_json = ?');   vals.push(extra.parser_json); }
    if (extra.error         !== undefined) { sets.push('error = ?');         vals.push(extra.error); }
    vals.push(mensajeId);
    db.prepare(`UPDATE mensajes_wa SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
  };

  try {
    // 1) Conseguir el texto
    let texto = Body ?? '';
    if (hasAudio) {
      const media = await downloadTwilioMedia(MediaUrl0);
      texto = await transcribeAudio({ buffer: media.buffer, contentType: media.contentType });
      setEstado('transcrito', { texto_original: texto });
    }
    if (!texto || !texto.trim()) {
      setEstado('error', { error: 'mensaje vacío' });
      await sendWhatsApp(From, 'Recibí tu mensaje pero llegó vacío. ¿Puedes repetirlo?');
      return;
    }

    // 2) Parsear con Claude
    const parsed = await parseMensaje(texto);
    setEstado('parseado', { parser_json: JSON.stringify(parsed) });

    // 3) Aplicar al libro
    const tryResolveSocioId = () => {
      const sRow = db.prepare('SELECT id FROM socios WHERE telefono = ?').get(From);
      return sRow?.id ?? null;
    };

    if (parsed.confianza < CONFIANZA_MIN || parsed.monto <= 0) {
      await sendWhatsApp(
        From,
        `No tengo suficiente confianza para registrar eso automáticamente.\n` +
        `Entendí: ${parsed.tipo} · $${parsed.monto} · ${parsed.concepto} (${Math.round(parsed.confianza * 100)}%).\n` +
        `Responde con más detalle (monto, concepto) y lo registro.`
      );
      return;
    }

    if (parsed.tipo === 'aportacion') {
      const socioId = tryResolveSocioId();
      if (!socioId) {
        await sendWhatsApp(From, `Recibí una aportación pero no tengo tu número ligado a un socio. Pide al admin registrar tu teléfono.`);
        return;
      }
      db.prepare(
        `INSERT INTO aportaciones (socio_id, monto_cents, estado, fecha, nota)
         VALUES (?, ?, 'recibido', ?, ?)`
      ).run(socioId, pesosToCents(parsed.monto), parsed.fecha, parsed.concepto);
    } else {
      db.prepare(
        `INSERT INTO movimientos (tipo, monto_cents, concepto, categoria, fecha, origen, socio_id, confianza, mensaje_id)
         VALUES (?, ?, ?, ?, ?, 'whatsapp', ?, ?, ?)`
      ).run(
        parsed.tipo,
        pesosToCents(parsed.monto),
        parsed.concepto,
        parsed.categoria,
        parsed.fecha,
        tryResolveSocioId(),
        parsed.confianza,
        mensajeId,
      );
    }
    setEstado('aplicado');

    const fmt = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(parsed.monto);
    await sendWhatsApp(
      From,
      `✓ Registrado: ${parsed.tipo} ${fmt} · ${parsed.concepto} (${parsed.categoria}) · ${parsed.fecha}`
    );
  } catch (err) {
    console.error('[wa] error:', err);
    setEstado('error', { error: String(err.message || err) });
    await sendWhatsApp(From, `No pude procesar tu mensaje: ${err.message}`);
  }
});

// Endpoint para revisar mensajes recibidos (debug/auditoría)
whatsappRouter.get('/messages', (req, res) => {
  const rows = db.prepare('SELECT * FROM mensajes_wa ORDER BY id DESC LIMIT 100').all();
  res.json(rows);
});
