# Flujo de Capital · Registro por WhatsApp

Sistema para llevar el flujo de caja del proyecto (socios, aportaciones, ingresos y
egresos) con un tablero en tiempo real y registro automático por WhatsApp
(texto + audio) usando Claude como parser e OpenAI / Groq Whisper para
transcripción.

## Stack

- **Backend:** Node.js 18+ / Express, SQLite (`better-sqlite3`), ES modules.
- **Parser IA:** Anthropic Claude (`claude-sonnet-4-6` por defecto).
- **Transcripción:** OpenAI Whisper o Groq Whisper (configurable).
- **Mensajería:** Twilio WhatsApp (sandbox o número aprobado).
- **Frontend:** React (el componente `client/flujo-capital.jsx`, adaptado para
  consumir la API REST — reemplaza `window.storage` con `fetch`).

## Arranque rápido

```bash
npm install
cp .env.example .env           # rellena claves
npm run seed                   # crea la BD e inserta socios iniciales
npm run dev                    # http://localhost:3000
```

Endpoints clave:

| Método | Ruta                        | Descripción                                |
| ------ | --------------------------- | ------------------------------------------ |
| GET    | `/api/dashboard`            | KPIs consolidados para el tablero          |
| GET    | `/api/socios`               | Lista de socios                            |
| POST   | `/api/socios`               | Alta de socio                              |
| GET    | `/api/aportaciones`         | Lista con filtros (`socio_id`, `estado`)   |
| POST   | `/api/aportaciones`         | Alta de aportación                         |
| GET    | `/api/movimientos`          | Lista (filtros: `tipo`, `desde`, `hasta`, `categoria`, `origen`) |
| POST   | `/api/movimientos`          | Alta manual                                |
| GET    | `/api/export/csv`           | Descarga CSV                               |
| GET    | `/api/export/pdf`           | Descarga PDF                               |
| POST   | `/wa/webhook`               | Webhook de Twilio (recibe texto/audio)     |
| GET    | `/wa/messages`              | Últimos mensajes procesados (auditoría)    |

Montos en API: pesos MXN con decimales (`1250.50`). Internamente se guardan en
centavos (`INTEGER`) para evitar drift de punto flotante.

## Datos iniciales (seed)

Se crean los 3 socios descritos en el brief:

- Socio A: $110,000 recibido + $90,000 comprometido
- Socio B: $40,000 recibido
- Socio C: $300,000 comprometido

> El artifact de React que compartiste trae otros números iniciales ($200k para
> Socio A unificado); se respetó el brief original. Si prefieres los del
> artifact, ajusta `seed()` en `server/db.js`.

## WhatsApp: cómo conectarlo

1. Activa el [Twilio WhatsApp Sandbox](https://www.twilio.com/docs/whatsapp/sandbox)
   o un número aprobado.
2. Apunta el webhook de mensajes entrantes a `POST https://<tu-host>/wa/webhook`.
3. Llena en `.env`:
   - `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`
   - `WHATSAPP_ALLOWED_FROM` con los números permitidos (opcional pero
     recomendado).
4. Opcional: liga el teléfono del socio a su registro en la tabla `socios`
   (`UPDATE socios SET telefono = 'whatsapp:+52...' WHERE id = 1`). Esto permite
   que las **aportaciones** enviadas por WhatsApp se liguen al socio correcto.

### Pipeline

```
WhatsApp ─▶ Twilio ─▶ /wa/webhook
                        │
                        ├─ texto  ──────────────┐
                        └─ audio ─▶ Whisper ────┤
                                                ▼
                                         Claude (parser JSON)
                                                │
                                                ▼
                                      INSERT en movimientos / aportaciones
                                                │
                                                ▼
                                      Respuesta de confirmación por WA
```

Si la `confianza` del parser es menor a **0.7**, el backend NO registra
automáticamente y pide al socio reformular el mensaje.

## Seguridad

- `POST /wa/webhook` valida la firma `X-Twilio-Signature` en `NODE_ENV=production`.
- Los endpoints `/api/*` usan un bearer token (`API_TOKEN`) si está
  configurado; si está vacío, quedan abiertos (sólo para dev local).
- Sólo se aceptan mensajes entrantes desde los números en
  `WHATSAPP_ALLOWED_FROM` cuando la lista está poblada.

## Migración a Postgres

`server/db.js` es el único archivo que habla con SQLite (vía
`better-sqlite3`). Para migrar, reemplaza ese módulo por uno basado en
`pg` y adapta la sintaxis de los placeholders (`$1, $2...` en lugar de `?`).
El resto del código usa consultas SQL estándar.

## Estructura

```
server/
  index.js               # Bootstrap Express
  db.js                  # SQLite + migrate/seed CLI
  schema.sql             # DDL
  middleware/auth.js     # Bearer token
  routes/
    socios.js
    aportaciones.js
    movimientos.js
    dashboard.js
    export.js            # CSV + PDF
    whatsapp.js          # Webhook Twilio
  services/
    transcribe.js        # Whisper (OpenAI/Groq)
    parser.js            # Claude
    whatsapp.js          # Envío + validación firma
client/
  flujo-capital.jsx      # UI React (la misma base visual del artifact)
public/
  index.html             # Landing mínima + debug del dashboard
```

## Pendientes / ideas

- [ ] Build real del frontend (Vite) y servirlo desde `/public`.
- [ ] Confirmación opcional por WhatsApp antes de registrar (actualmente sólo
  si `confianza < 0.7`).
- [ ] Reportes mensuales automáticos al admin.
- [ ] Export a Excel con fórmulas.
- [ ] Autenticación por socio (hoy es un solo token para todo).
