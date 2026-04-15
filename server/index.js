import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from './db.js';
import { requireApiToken } from './middleware/auth.js';
import { sociosRouter } from './routes/socios.js';
import { aportacionesRouter } from './routes/aportaciones.js';
import { movimientosRouter } from './routes/movimientos.js';
import { dashboardRouter } from './routes/dashboard.js';
import { exportRouter } from './routes/export.js';
import { whatsappRouter } from './routes/whatsapp.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Aplica migraciones al arrancar (idempotente).
migrate();

const app = express();

// Twilio manda application/x-www-form-urlencoded al webhook.
app.use('/wa/webhook', express.urlencoded({ extended: false }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (req, res) => res.json({ ok: true }));

// WhatsApp webhook NO lleva token — va firmado por Twilio.
app.use('/wa', whatsappRouter);

// API protegida por token (si API_TOKEN está set).
app.use('/api/socios',        requireApiToken, sociosRouter);
app.use('/api/aportaciones',  requireApiToken, aportacionesRouter);
app.use('/api/movimientos',   requireApiToken, movimientosRouter);
app.use('/api/dashboard',     requireApiToken, dashboardRouter);
app.use('/api/export',        requireApiToken, exportRouter);

// Frontend estático (tablero React compilado o el HTML simple incluido).
app.use(express.static(path.join(__dirname, '..', 'public')));

// Error handler
app.use((err, req, res, _next) => {
  console.error('[err]', err);
  res.status(err.status || 500).json({ error: err.message || 'internal_error' });
});

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`Flujo de capital corriendo en http://localhost:${port}`);
});
