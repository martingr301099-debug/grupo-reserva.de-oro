import { Router } from 'express';
import { stringify } from 'csv-stringify/sync';
import PDFDocument from 'pdfkit';
import { db, centsToPesos } from '../db.js';

export const exportRouter = Router();

function buildRows() {
  const aportaciones = db.prepare(`
    SELECT a.fecha, ('Aportación ' || a.estado) AS tipo, s.nombre AS concepto,
           'Capital' AS categoria, a.monto_cents
    FROM aportaciones a JOIN socios s ON s.id = a.socio_id
    ORDER BY a.fecha
  `).all();
  const movimientos = db.prepare(`
    SELECT fecha, tipo, concepto, COALESCE(categoria,'-') AS categoria, monto_cents
    FROM movimientos ORDER BY fecha
  `).all();
  return [...aportaciones, ...movimientos]
    .sort((a, b) => a.fecha.localeCompare(b.fecha))
    .map((r) => ({ ...r, monto: centsToPesos(r.monto_cents) }));
}

exportRouter.get('/csv', (req, res) => {
  const rows = buildRows().map((r) => ({
    Fecha: r.fecha, Tipo: r.tipo, Concepto: r.concepto,
    Categoria: r.categoria, Monto_MXN: r.monto,
  }));
  const csv = stringify(rows, { header: true });
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition',
    `attachment; filename="flujo-capital-${new Date().toISOString().slice(0,10)}.csv"`);
  res.send(csv);
});

exportRouter.get('/pdf', (req, res) => {
  const rows = buildRows();
  const totals = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN estado = 'recibido'     THEN monto_cents END), 0) AS r,
      COALESCE(SUM(CASE WHEN estado = 'comprometido' THEN monto_cents END), 0) AS c
    FROM aportaciones`).get();
  const mov = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN tipo='ingreso' THEN monto_cents END),0) AS i,
      COALESCE(SUM(CASE WHEN tipo='egreso'  THEN monto_cents END),0) AS e
    FROM movimientos`).get();
  const saldo = totals.r + mov.i - mov.e;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition',
    `attachment; filename="flujo-capital-${new Date().toISOString().slice(0,10)}.pdf"`);

  const doc = new PDFDocument({ margin: 40, size: 'LETTER' });
  doc.pipe(res);

  const fmt = (n) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(n);

  doc.fontSize(18).text('Flujo de Capital', { align: 'left' });
  doc.fontSize(10).fillColor('#555')
    .text(`Generado: ${new Date().toLocaleString('es-MX')}`);
  doc.moveDown();

  doc.fillColor('#000').fontSize(12).text('Resumen', { underline: true });
  doc.fontSize(10)
    .text(`Capital recibido:     ${fmt(centsToPesos(totals.r))}`)
    .text(`Comprometido:         ${fmt(centsToPesos(totals.c))}`)
    .text(`Ingresos:             ${fmt(centsToPesos(mov.i))}`)
    .text(`Egresos:              ${fmt(centsToPesos(mov.e))}`)
    .text(`Saldo en caja:        ${fmt(centsToPesos(saldo))}`);
  doc.moveDown();

  doc.fontSize(12).text('Detalle', { underline: true });
  doc.moveDown(0.3);
  doc.fontSize(9);

  const colX = { fecha: 40, tipo: 105, concepto: 200, cat: 370, monto: 480 };
  doc.font('Helvetica-Bold');
  doc.text('Fecha', colX.fecha, doc.y, { continued: true });
  doc.text('Tipo',  colX.tipo, undefined, { continued: true });
  doc.text('Concepto', colX.concepto, undefined, { continued: true });
  doc.text('Cat.', colX.cat, undefined, { continued: true });
  doc.text('Monto', colX.monto);
  doc.font('Helvetica');
  doc.moveTo(40, doc.y).lineTo(555, doc.y).stroke();

  rows.forEach((r) => {
    if (doc.y > 730) doc.addPage();
    const y = doc.y + 3;
    doc.text(r.fecha, colX.fecha, y, { width: 60 });
    doc.text(r.tipo, colX.tipo, y, { width: 90 });
    doc.text(r.concepto, colX.concepto, y, { width: 165 });
    doc.text(r.categoria ?? '-', colX.cat, y, { width: 100 });
    doc.text(fmt(r.monto), colX.monto, y, { width: 80, align: 'right' });
    doc.moveDown(0.6);
  });

  doc.end();
});
