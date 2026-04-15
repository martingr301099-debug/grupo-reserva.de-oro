import { Router } from 'express';
import { db } from '../db.js';

export const sociosRouter = Router();

sociosRouter.get('/', (req, res) => {
  const rows = db.prepare('SELECT * FROM socios ORDER BY id').all();
  res.json(rows);
});

sociosRouter.get('/:id', (req, res) => {
  const row = db.prepare('SELECT * FROM socios WHERE id = ?').get(req.params.id);
  if (!row) return res.status(404).json({ error: 'not_found' });
  res.json(row);
});

sociosRouter.post('/', (req, res) => {
  const { nombre, alias, telefono } = req.body || {};
  if (!nombre) return res.status(400).json({ error: 'nombre_required' });
  try {
    const info = db
      .prepare('INSERT INTO socios (nombre, alias, telefono) VALUES (?, ?, ?)')
      .run(nombre, alias ?? null, telefono ?? null);
    res.status(201).json(db.prepare('SELECT * FROM socios WHERE id = ?').get(info.lastInsertRowid));
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'nombre_duplicado' });
    }
    throw err;
  }
});

sociosRouter.put('/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM socios WHERE id = ?').get(req.params.id);
  if (!current) return res.status(404).json({ error: 'not_found' });
  const { nombre, alias, telefono } = req.body || {};
  db.prepare(
    'UPDATE socios SET nombre = ?, alias = ?, telefono = ? WHERE id = ?'
  ).run(nombre ?? current.nombre, alias ?? current.alias, telefono ?? current.telefono, req.params.id);
  res.json(db.prepare('SELECT * FROM socios WHERE id = ?').get(req.params.id));
});

sociosRouter.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM socios WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not_found' });
  res.status(204).end();
});
