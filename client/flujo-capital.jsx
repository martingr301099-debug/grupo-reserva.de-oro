import { useState, useEffect, useCallback } from "react";
import {
  TrendingUp, TrendingDown, Wallet, Users, Download,
  Plus, Trash2, AlertCircle, RefreshCw,
} from "lucide-react";

// Cliente del backend. El token sólo se exige si API_TOKEN está configurado en .env.
const API_BASE = import.meta.env?.VITE_API_BASE ?? "";
const API_TOKEN = import.meta.env?.VITE_API_TOKEN ?? "";

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (API_TOKEN) headers.Authorization = `Bearer ${API_TOKEN}`;
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`${res.status} ${res.statusText}: ${text}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

const CATEGORIAS = [
  "Operación", "Nómina", "Marketing", "Legal", "Insumos",
  "Servicios", "Inversión", "Ingreso/Factura", "Otro",
];

export default function FlujoCapital() {
  const [socios, setSocios] = useState([]);
  const [aportaciones, setAportaciones] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tab, setTab] = useState("resumen");

  const [form, setForm] = useState({
    tipo: "egreso", monto: "", concepto: "", categoria: "Operación",
    fecha: new Date().toISOString().slice(0, 10),
  });

  const [nuevoSocio, setNuevoSocio] = useState({
    nombre: "", monto: "", estado: "recibido",
  });

  const recargar = useCallback(async () => {
    setLoading(true);
    try {
      const [s, a, m, d] = await Promise.all([
        api("/api/socios"),
        api("/api/aportaciones"),
        api("/api/movimientos"),
        api("/api/dashboard"),
      ]);
      setSocios(s);
      setAportaciones(a);
      setMovimientos(m);
      setDashboard(d);
    } catch (err) {
      console.error("recargar:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { recargar(); }, [recargar]);

  const fmt = (n) => new Intl.NumberFormat("es-MX", {
    style: "currency", currency: "MXN", maximumFractionDigits: 0,
  }).format(n ?? 0);

  const withSaving = async (fn) => {
    setSaving(true);
    try { await fn(); await recargar(); }
    catch (err) { console.error(err); alert(err.message); }
    finally { setSaving(false); }
  };

  const agregarMovimiento = () =>
    withSaving(async () => {
      if (!form.monto || !form.concepto) return;
      await api("/api/movimientos", {
        method: "POST",
        body: JSON.stringify({ ...form, monto: Number(form.monto) }),
      });
      setForm({ ...form, monto: "", concepto: "" });
    });

  const eliminarMovimiento = (id) =>
    withSaving(() => api(`/api/movimientos/${id}`, { method: "DELETE" }));

  const agregarSocioYAporte = () =>
    withSaving(async () => {
      if (!nuevoSocio.nombre || !nuevoSocio.monto) return;
      const socio = await api("/api/socios", {
        method: "POST",
        body: JSON.stringify({ nombre: nuevoSocio.nombre }),
      });
      await api("/api/aportaciones", {
        method: "POST",
        body: JSON.stringify({
          socio_id: socio.id,
          monto: Number(nuevoSocio.monto),
          estado: nuevoSocio.estado,
          fecha: new Date().toISOString().slice(0, 10),
        }),
      });
      setNuevoSocio({ nombre: "", monto: "", estado: "recibido" });
    });

  const toggleEstadoAporte = (aporte) =>
    withSaving(() =>
      api(`/api/aportaciones/${aporte.id}`, {
        method: "PUT",
        body: JSON.stringify({
          estado: aporte.estado === "recibido" ? "comprometido" : "recibido",
        }),
      }),
    );

  const eliminarAporte = (id) =>
    withSaving(() => api(`/api/aportaciones/${id}`, { method: "DELETE" }));

  const descargar = (kind) => {
    const url = `${API_BASE}/api/export/${kind}${API_TOKEN ? `?token=${encodeURIComponent(API_TOKEN)}` : ""}`;
    window.open(url, "_blank");
  };

  const t = dashboard?.totales ?? {
    recibido: 0, comprometido: 0, ingresos: 0, egresos: 0,
    saldo: 0, capital_total: 0,
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Cargando…</div>;

  return (
    <div className="min-h-screen bg-slate-50 p-4 max-w-5xl mx-auto">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Flujo de Capital</h1>
          <p className="text-xs text-slate-500">
            Backend SQLite · {saving ? "Guardando…" : "Sincronizado"}
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={recargar} className="p-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-100">
            <RefreshCw className="w-4 h-4 text-slate-600" />
          </button>
          <button onClick={() => descargar("csv")} className="flex items-center gap-1 px-3 py-2 bg-slate-900 text-white rounded-lg text-sm hover:bg-slate-700">
            <Download className="w-4 h-4" /> CSV
          </button>
          <button onClick={() => descargar("pdf")} className="flex items-center gap-1 px-3 py-2 bg-slate-700 text-white rounded-lg text-sm hover:bg-slate-600">
            <Download className="w-4 h-4" /> PDF
          </button>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4">
        <Kpi icon={<Wallet className="w-3 h-3" />} label="Saldo en Caja"
             value={fmt(t.saldo)} className={t.saldo >= 0 ? "text-emerald-600" : "text-red-600"} />
        <Kpi icon={<Users className="w-3 h-3" />}  label="Capital Recibido" value={fmt(t.recibido)} />
        <Kpi icon={<AlertCircle className="w-3 h-3" />} label="Comprometido"
             value={fmt(t.comprometido)} className="text-amber-600" />
        <Kpi icon={<TrendingDown className="w-3 h-3" />} label="Egresos"
             value={fmt(t.egresos)} className="text-red-600" />
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-3 bg-white p-1 rounded-lg border border-slate-200 w-fit">
        {["resumen", "movimientos", "socios"].map((x) => (
          <button key={x} onClick={() => setTab(x)}
                  className={`px-4 py-1.5 rounded text-sm font-medium capitalize ${tab === x ? "bg-slate-900 text-white" : "text-slate-600"}`}>
            {x}
          </button>
        ))}
      </div>

      {tab === "resumen" && (
        <div className="bg-white p-5 rounded-xl border border-slate-200 space-y-3">
          <h2 className="font-semibold text-slate-900">Resumen ejecutivo</h2>
          <div className="text-sm text-slate-700 space-y-2">
            <Row label="Capital total levantado" value={fmt(t.capital_total)} strong />
            <Row label="— Recibido en caja" value={fmt(t.recibido)} valueClass="text-emerald-600" />
            <Row label="— Pendiente de recibir" value={fmt(t.comprometido)} valueClass="text-amber-600" />
            <Row label="+ Otros ingresos" value={fmt(t.ingresos)} />
            <Row label="− Egresos acumulados" value={`-${fmt(t.egresos)}`} valueClass="text-red-600" />
            <div className="flex justify-between pt-2 text-base">
              <span className="font-semibold">Saldo disponible hoy</span>
              <span className={`font-bold ${t.saldo >= 0 ? "text-emerald-600" : "text-red-600"}`}>{fmt(t.saldo)}</span>
            </div>
          </div>

          {dashboard?.por_socio?.length > 0 && (
            <div className="mt-4">
              <h3 className="font-semibold text-slate-900 text-sm mb-2">Por socio</h3>
              <div className="text-xs text-slate-600 space-y-1">
                {dashboard.por_socio.map((s) => (
                  <div key={s.id} className="flex justify-between border-b border-slate-100 pb-1">
                    <span>{s.nombre}</span>
                    <span>
                      <span className="text-emerald-600">{fmt(s.recibido)}</span>
                      {" · "}
                      <span className="text-amber-600">{fmt(s.comprometido)}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {t.comprometido > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
              <strong>Atención:</strong> {fmt(t.comprometido)} están comprometidos pero no han entrado a caja.
            </div>
          )}
        </div>
      )}

      {tab === "movimientos" && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <h3 className="font-semibold text-slate-900 mb-3 text-sm">Registrar movimiento</h3>
            <div className="grid grid-cols-2 gap-2">
              <select value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}
                      className="border border-slate-300 rounded px-3 py-2 text-sm">
                <option value="egreso">Egreso (gasto)</option>
                <option value="ingreso">Ingreso (factura cobrada)</option>
              </select>
              <input type="number" placeholder="Monto" value={form.monto}
                     onChange={(e) => setForm({ ...form, monto: e.target.value })}
                     className="border border-slate-300 rounded px-3 py-2 text-sm" />
              <input type="text" placeholder="Concepto" value={form.concepto}
                     onChange={(e) => setForm({ ...form, concepto: e.target.value })}
                     className="border border-slate-300 rounded px-3 py-2 text-sm col-span-2" />
              <select value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })}
                      className="border border-slate-300 rounded px-3 py-2 text-sm">
                {CATEGORIAS.map((c) => <option key={c}>{c}</option>)}
              </select>
              <input type="date" value={form.fecha}
                     onChange={(e) => setForm({ ...form, fecha: e.target.value })}
                     className="border border-slate-300 rounded px-3 py-2 text-sm" />
              <button onClick={agregarMovimiento}
                      className="col-span-2 bg-slate-900 text-white py-2 rounded text-sm font-medium flex items-center justify-center gap-1">
                <Plus className="w-4 h-4" />Agregar
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {movimientos.length === 0 ? (
              <div className="p-6 text-center text-sm text-slate-500">Sin movimientos aún</div>
            ) : movimientos.map((m) => (
              <div key={m.id} className="flex items-center justify-between p-3 border-b border-slate-100 last:border-0">
                <div className="flex items-center gap-3 flex-1 min-w-0">
                  <div className={`p-2 rounded-lg ${m.tipo === "ingreso" ? "bg-emerald-50" : "bg-red-50"}`}>
                    {m.tipo === "ingreso"
                      ? <TrendingUp className="w-4 h-4 text-emerald-600" />
                      : <TrendingDown className="w-4 h-4 text-red-600" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900 truncate">{m.concepto}</div>
                    <div className="text-xs text-slate-500">
                      {m.categoria} · {m.fecha}
                      {m.origen === "whatsapp" && <span className="ml-2 text-emerald-600">WA</span>}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`font-semibold text-sm ${m.tipo === "ingreso" ? "text-emerald-600" : "text-red-600"}`}>
                    {m.tipo === "ingreso" ? "+" : "-"}{fmt(m.monto)}
                  </span>
                  <button onClick={() => eliminarMovimiento(m.id)} className="text-slate-400 hover:text-red-600">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "socios" && (
        <div className="space-y-3">
          <div className="bg-white p-4 rounded-xl border border-slate-200">
            <h3 className="font-semibold text-slate-900 mb-3 text-sm">Agregar socio / aportación</h3>
            <div className="grid grid-cols-2 gap-2">
              <input type="text" placeholder="Nombre" value={nuevoSocio.nombre}
                     onChange={(e) => setNuevoSocio({ ...nuevoSocio, nombre: e.target.value })}
                     className="border border-slate-300 rounded px-3 py-2 text-sm col-span-2" />
              <input type="number" placeholder="Aportación" value={nuevoSocio.monto}
                     onChange={(e) => setNuevoSocio({ ...nuevoSocio, monto: e.target.value })}
                     className="border border-slate-300 rounded px-3 py-2 text-sm" />
              <select value={nuevoSocio.estado}
                      onChange={(e) => setNuevoSocio({ ...nuevoSocio, estado: e.target.value })}
                      className="border border-slate-300 rounded px-3 py-2 text-sm">
                <option value="recibido">Recibido</option>
                <option value="comprometido">Comprometido</option>
              </select>
              <button onClick={agregarSocioYAporte}
                      className="col-span-2 bg-slate-900 text-white py-2 rounded text-sm font-medium">
                Agregar socio
              </button>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            {aportaciones.map((a) => (
              <div key={a.id} className="flex items-center justify-between p-3 border-b border-slate-100 last:border-0">
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium text-slate-900">{a.socio_nombre}</div>
                  <div className="text-xs text-slate-500">{a.fecha}{a.nota ? ` · ${a.nota}` : ""}</div>
                </div>
                <button onClick={() => toggleEstadoAporte(a)}
                        className={`text-xs px-2 py-1 rounded mr-2 ${a.estado === "recibido" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
                  {a.estado}
                </button>
                <span className="font-semibold text-sm text-slate-900 mr-2">{fmt(a.monto)}</span>
                <button onClick={() => eliminarAporte(a.id)} className="text-slate-400 hover:text-red-600">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-slate-400 text-center mt-6">
        Datos persistidos en SQLite. Registra por WhatsApp enviando texto o audio al número conectado.
      </p>
    </div>
  );
}

function Kpi({ icon, label, value, className = "text-slate-900" }) {
  return (
    <div className="bg-white p-4 rounded-xl border border-slate-200">
      <div className="flex items-center gap-2 text-slate-500 text-xs mb-1">{icon}{label}</div>
      <div className={`text-xl font-bold ${className}`}>{value}</div>
    </div>
  );
}

function Row({ label, value, strong, valueClass = "" }) {
  return (
    <div className="flex justify-between border-b border-slate-100 pb-2">
      <span>{label}</span>
      <span className={`${strong ? "font-semibold" : "font-semibold"} ${valueClass}`}>{value}</span>
    </div>
  );
}
