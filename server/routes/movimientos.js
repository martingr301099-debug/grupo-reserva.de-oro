import { Router } from 'express';
import { db, pesosToCents, centsToPesos } from '../db.js';

export const movimientosRouter = Router();

const CATEGORIAS = new Set([
  'Operación', 'Nómina', 'Marketing', 'Legal', 'Insumos',
  'Servicios', 'Inversión', 'Ingreso/Factura', 'Otro',
]);

const serialize = (row) => row && ({ ...row, monto: centsToPesos(row.monto_cents) });

movimientosRouter.get('/', (req, res) => {
  const { tipo, desde, hasta, categoria, origen } = req.query;
  const where = [];
  const params = [];
  if (tipo)      { where.push('tipo = ?');      params.push(tipo); }
  if (desde)     { where.push('fecha >= ?');    params.push(desde); }
  if (hasta)     { where.push('fecha <= ?');    params.push(hasta); }
  if (categoria) { where.push('categoria = ?'); params.push(categoria); }
  if (origen)    { where.push('origen = ?');    params.push(origen); }
  const sql =
    `SELECT * FROM movimientos
     ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
     ORDER BY fecha DESC, id DESC`;
  res.json(db.prepare(sql).all(...params).map(serialize));
});

movimientosRouter.post('/', (req, res) => {
  const { tipo, monto, concepto, categoria, fecha, origen, socio_id, confianza, mensaje_id } = req.body || {};
  if (!tipo || !['ingreso', 'egreso'].includes(tipo)) return res.status(400).json({ error: 'tipo_invalido' });
  if (!concepto) return res.status(400).json({ error: 'concepto_required' });
  if (!fecha)    return res.status(400).json({ error: 'fecha_required' });
  const cents = pesosToCents(monto);
  if (!Number.isFinite(cents) || cents <= 0) return res.status(400).json({ error: 'monto_invalido' });
  const cat = categoria && CATEGORIAS.has(categoria) ? categoria : (categoria ?? 'Otro');

  const info = db.prepare(
    `INSERT INTO movimientos (tipo, monto_cents, concepto, categoria, fecha, origen, socio_id, confianza, mensaje_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    tipo, cents, concepto, cat, fecha,
    origen && ['manual','whatsapp'].includes(origen) ? origen : 'manual',
    socio_id ?? null,
    confianza ?? null,
    mensaje_id ?? null,
  );
  res.status(201).json(serialize(
    db.prepare('SELECT * FROM movimientos WHERE id = ?').get(info.lastInsertRowid)
  ));
});

movimientosRouter.put('/:id', (req, res) => {
  const current = db.prepare('SELECT * FROM movimientos WHERE id = ?').get(req.params.id);
  if (!current) return res.status(404).json({ error: 'not_found' });
  const { tipo, monto, concepto, categoria, fecha } = req.body || {};
  const cents = monto != null ? pesosToCents(monto) : current.monto_cents;
  db.prepare(
    `UPDATE movimientos SET tipo = ?, monto_cents = ?, concepto = ?, categoria = ?, fecha = ?
     WHERE id = ?`
  ).run(
    tipo ?? current.tipo,
    cents,
    concepto ?? current.concepto,
    categoria ?? current.categoria,
    fecha ?? current.fecha,
    req.params.id,
  );
  res.json(serialize(db.prepare('SELECT * FROM movimientos WHERE id = ?').get(req.params.id)));
});

movimientosRouter.delete('/:id', (req, res) => {
  const info = db.prepare('DELETE FROM movimientos WHERE id = ?').run(req.params.id);
  if (info.changes === 0) return res.status(404).json({ error: 'not_found' });
  res.status(204).end();
});
