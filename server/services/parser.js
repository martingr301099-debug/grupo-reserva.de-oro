import 'dotenv/config';
import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-4-6';

const CATEGORIAS = [
  'Operación', 'Nómina', 'Marketing', 'Legal', 'Insumos',
  'Servicios', 'Inversión', 'Ingreso/Factura', 'Otro',
];

const SYSTEM_PROMPT = `Eres un asistente contable. Recibes un mensaje en español (México) de un socio
describiendo un movimiento de dinero: un gasto (egreso), un cobro (ingreso) o una aportación de capital.
Tu única tarea es devolver UN SOLO objeto JSON con esta forma EXACTA:

{
  "tipo": "egreso" | "ingreso" | "aportacion",
  "monto": number,                 // en pesos MXN, sin signo
  "concepto": string,              // descripción corta (máx ~80 chars)
  "categoria": string,             // una de: ${CATEGORIAS.join(', ')} (o "Capital" si tipo=aportacion)
  "fecha": "YYYY-MM-DD",           // si el usuario no especifica, usa la fecha de hoy
  "confianza": number              // tu confianza de 0 a 1
}

Reglas:
- Si no puedes determinar con seguridad el tipo o el monto, devuelve confianza < 0.5.
- Si el mensaje NO es un movimiento de dinero (saludo, pregunta, etc.), devuelve {"tipo":"egreso","monto":0,"concepto":"no_parseable","categoria":"Otro","fecha":"<hoy>","confianza":0}.
- Normaliza el monto: "dos mil quinientos" → 2500. "2.5k" → 2500. "$1,250.50" → 1250.5.
- "Pagué", "gasté", "compré" → egreso. "Cobré", "me pagaron", "factura cobrada" → ingreso. "Aporté", "depositó el socio" → aportacion.
- NO incluyas texto fuera del JSON. NO uses bloques de código markdown. Solo el objeto JSON.`;

export async function parseMensaje(texto, { hoy = new Date().toISOString().slice(0, 10) } = {}) {
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 400,
    system: SYSTEM_PROMPT.replaceAll('<hoy>', hoy),
    messages: [{ role: 'user', content: `Mensaje recibido (hoy es ${hoy}): ${texto}` }],
  });

  const text = res.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('')
    .trim();

  // Extrae el primer bloque JSON si el modelo agregó texto adicional pese a las instrucciones.
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error(`parser: sin JSON en respuesta: ${text.slice(0, 200)}`);

  const data = JSON.parse(match[0]);

  // Validación mínima
  if (!['egreso', 'ingreso', 'aportacion'].includes(data.tipo)) {
    throw new Error(`parser: tipo inválido: ${data.tipo}`);
  }
  data.monto = Number(data.monto);
  data.confianza = Number(data.confianza);
  if (!data.fecha) data.fecha = hoy;
  if (!data.categoria) data.categoria = data.tipo === 'aportacion' ? 'Capital' : 'Otro';
  return data;
}
