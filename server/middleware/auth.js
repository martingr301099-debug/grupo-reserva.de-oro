// Token-bearer muy simple para proteger la API del tablero.
// Si API_TOKEN está vacío en el env, se desactiva (útil en dev local).
export function requireApiToken(req, res, next) {
  const expected = process.env.API_TOKEN;
  if (!expected) return next();

  const header = req.get('authorization') || '';
  const m = header.match(/^Bearer\s+(.+)$/i);
  const token = m ? m[1] : req.query.token;
  if (token && token === expected) return next();
  return res.status(401).json({ error: 'unauthorized' });
}
