import { Router } from 'express';
import { db, pesosToCents, centsToPesos } from '../db.js';

export const aportacionesRouter = Router();

const serialize = (row) => row && ({ ...row, monto: centsToPesos(row.monto_cents) });

aportacionesRouter.get('/', (req, res) => {
  const { socio_id, estado } = req.query;
  const where = [];
  const params = [];
  if (socio_id) { where.push('socio_id = ?'); params.push(socio_id); }
  if (estado)   { where.push('estado = ?');   params.push(estado); }
  const sql =
    `SELECT a.*, s.nombre AS socio_nombre
     FROM aportaciones a
     JOIN socios s ON s.id = a.socio_id
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY a.fecha DESC, a.id DESC`;
  res.json(db.prepare(sql).all(...params).map(serialize));
});

aportacionesRouter.post('/', (req, res) => {
  const { socio_id, monto, estado, fecha, nota } = req.body || {};
  if (!socio_id || monto == null || !estado || !fecha) {
    return res.status(400).json({ error: 'socio_id, monto, estado, fecha requeridos' });
  }
  if (!['comprometido', 'recibido'].includes(estado)) {
    return res.status(400).json({ error: 'estado_invalido' });
  }
  const cents = pesosToCents(monto);
  if (!Number.isFinite(cents) || cents <= 0) {
    return res.status(400).json({ error: 'monto_invalido' });
  }
  const info = db.prepare(
    `INSERT INTO aportaciones (socio_id, monto_cents, estado, fecha, nota)
     VALUES (?, ?, ?, ?, ?)`
  ).run(socio_id, cents, estado, fecha, nota ?? null);
  res.status(201).json(serialize(
    db.prepare('SELECT * FROM aportaciones WHERE id = ?').get(info.lastInsertRowid)
  ));
});

aportacionesRouter.put('/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM aportaciones WHERE id = ?').get(req.params.id);
  if (!current) return res.status(404).json({ error: 'not_found' });
  const { socio_id, monto, estado, fecha, nota } = req.body || {};
  const cents = monto != null ? pesosToCents(monto) : current.monto_cents;
  db.prepare(
    `UPDATE aportaciones SET socio_id = ?, monto_cents = ?, estado = ?, fecha = ?, nota = ?
     WHERE id = ?`
  ).run(
    socio_id ?? current.socio_id,
    cents,
    estado ?? current.estado,
    fecha ?? current.fecha,
    nota ?? current.nota,
    req.params.id
  );
  res.json(serialize(db.prepare('SELECT * FROM aportaciones WHERE id = ?').get(req.params.id)));
});

aportacionesRouter.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM aportaciones WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not_found' });
  res.status(204).end();
});
