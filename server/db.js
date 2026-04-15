import 'dotenv/config';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const dbPath = process.env.SQLITE_PATH || './data/flujo.sqlite';
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function migrate() {
  const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  db.exec(schema);
}

export function seed() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM socios').get().n;
  if (count > 0) {
    console.log('seed: socios ya existen, saltando.');
    return;
  }
  const insertSocio = db.prepare(
    'INSERT INTO socios (nombre, alias) VALUES (?, ?)'
  );
  const insertAporte = db.prepare(
    `INSERT INTO aportaciones (socio_id, monto_cents, estado, fecha, nota)
     VALUES (?, ?, ?, ?, ?)`
  );

  const today = new Date().toISOString().slice(0, 10);
  const tx = db.transaction(() => {
    const a = insertSocio.run('Socio A', 'A').lastInsertRowid;
    const b = insertSocio.run('Socio B', 'B').lastInsertRowid;
    const c = insertSocio.run('Socio C', 'C').lastInsertRowid;
    insertAporte.run(a, 110_000_00, 'recibido', today, 'Aportación inicial recibida');
    insertAporte.run(a,  90_000_00, 'comprometido', today, 'Pendiente de depósito');
    insertAporte.run(b,  40_000_00, 'recibido', today, 'Aportación inicial recibida');
    insertAporte.run(c, 300_000_00, 'comprometido', today, 'Comprometido, aún no entra a caja');
  });
  tx();
  console.log('seed: socios y aportaciones iniciales insertadas.');
}

// Helpers pesos <-> centavos
export const pesosToCents = (p) => Math.round(Number(p) * 100);
export const centsToPesos = (c) => Number(c) / 100;

// CLI
if (import.meta.url === `file://${process.argv[1]}`) {
  const args = new Set(process.argv.slice(2));
  if (args.has('--migrate')) migrate();
  if (args.has('--seed')) { migrate(); seed(); }
  if (args.size === 0) {
    console.log('Uso: node server/db.js --migrate | --seed');
  }
}
