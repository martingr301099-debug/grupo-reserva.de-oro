import { Router } from 'express';
import { db, centsToPesos } from '../db.js';

export const dashboardRouter = Router();

// Vista agregada que usa el tablero para pintar KPIs sin cálculos en el cliente.
dashboardRouter.get('/', (req, res) => {
  const socios = db.prepare('SELECT * FROM socios ORDER BY id').all();

  const aportacionesBySocio = db.prepare(`
    SELECT socio_id, estado, SUM(monto_cents) AS total_cents
    FROM aportaciones GROUP BY socio_id, estado
  `).all();

  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN estado = 'recibido'     THEN monto_cents END), 0) AS recibido_cents,
      COALESCE(SUM(CASE WHEN estado = 'comprometido' THEN monto_cents END), 0) AS comprometido_cents
    FROM aportaciones
  `).get();

  const movTotals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN tipo = 'ingreso' THEN monto_cents END), 0) AS ingresos_cents,
      COALESCE(SUM(CASE WHEN tipo = 'egreso'  THEN monto_cents END), 0) AS egresos_cents
    FROM movimientos
  `).get();

  const saldoCents =
    totals.recibido_cents + movTotals.ingresos_cents - movTotals.egresos_cents;

  const porSocio = socios.map((s) => {
    const rec = aportacionesBySocio.find((a) => a.socio_id === s.id && a.estado === 'recibido');
    const com = aportacionesBySocio.find((a) => a.socio_id === s.id && a.estado === 'comprometido');
    return {
      id: s.id,
      nombre: s.nombre,
      alias: s.alias,
      recibido: centsToPesos(rec?.total_cents ?? 0),
      comprometido: centsToPesos(com?.total_cents ?? 0),
    };
  });

  const egresosPorCategoria = db.prepare(`
    SELECT categoria, SUM(monto_cents) AS total_cents
    FROM movimientos WHERE tipo = 'egreso'
    GROUP BY categoria ORDER BY total_cents DESC
  `).all().map((r) => ({ categoria: r.categoria, total: centsToPesos(r.total_cents) }));

  res.json({
    totales: {
      recibido:     centsToPesos(totals.recibido_cents),
      comprometido: centsToPesos(totals.comprometido_cents),
      ingresos:     centsToPesos(movTotals.ingresos_cents),
      egresos:      centsToPesos(movTotals.egresos_cents),
      saldo:        centsToPesos(saldoCents),
      capital_total: centsToPesos(totals.recibido_cents + totals.comprometido_cents),
    },
    por_socio: porSocio,
    egresos_por_categoria: egresosPorCategoria,
  });
});
