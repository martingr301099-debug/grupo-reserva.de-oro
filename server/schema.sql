-- Flujo de capital · esquema base (SQLite)
-- Montos en centavos (INTEGER) para evitar drift de punto flotante.
-- 1 peso = 100 centavos. Las APIs externas exponen y aceptan pesos como número decimal.

PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS socios (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre      TEXT NOT NULL UNIQUE,
  alias       TEXT,
  telefono    TEXT,                                     -- E.164, opcional (para mapear remitente WA)
  creado_en   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS aportaciones (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  socio_id       INTEGER NOT NULL REFERENCES socios(id) ON DELETE CASCADE,
  monto_cents    INTEGER NOT NULL CHECK (monto_cents > 0),
  estado         TEXT NOT NULL CHECK (estado IN ('comprometido','recibido')),
  fecha          TEXT NOT NULL,                         -- YYYY-MM-DD
  nota           TEXT,
  creado_en      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_aportaciones_socio ON aportaciones(socio_id);
CREATE INDEX IF NOT EXISTS idx_aportaciones_estado ON aportaciones(estado);

CREATE TABLE IF NOT EXISTS movimientos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo           TEXT NOT NULL CHECK (tipo IN ('ingreso','egreso')),
  monto_cents    INTEGER NOT NULL CHECK (monto_cents > 0),
  concepto       TEXT NOT NULL,
  categoria      TEXT,
  fecha          TEXT NOT NULL,                         -- YYYY-MM-DD
  origen         TEXT NOT NULL DEFAULT 'manual'         -- 'manual' | 'whatsapp'
                   CHECK (origen IN ('manual','whatsapp')),
  socio_id       INTEGER REFERENCES socios(id) ON DELETE SET NULL,
  confianza      REAL,                                  -- 0..1 si vino de IA
  mensaje_id     INTEGER REFERENCES mensajes_wa(id) ON DELETE SET NULL,
  creado_en      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_movimientos_fecha ON movimientos(fecha);
CREATE INDEX IF NOT EXISTS idx_movimientos_tipo  ON movimientos(tipo);

CREATE TABLE IF NOT EXISTS mensajes_wa (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  twilio_sid         TEXT UNIQUE,                       -- MessageSid para idempotencia
  from_number        TEXT NOT NULL,
  tipo_contenido     TEXT NOT NULL CHECK (tipo_contenido IN ('text','audio')),
  texto_original     TEXT,                              -- texto recibido o transcripción
  media_url          TEXT,                              -- URL del audio en Twilio
  estado             TEXT NOT NULL DEFAULT 'recibido'
                       CHECK (estado IN ('recibido','transcrito','parseado','aplicado','error')),
  parser_json        TEXT,                              -- JSON crudo devuelto por Claude
  error              TEXT,
  creado_en          TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_mensajes_wa_from ON mensajes_wa(from_number);
CREATE INDEX IF NOT EXISTS idx_mensajes_wa_estado ON mensajes_wa(estado);
