'use client'
import { useEffect, useState } from 'react'
import Sidebar from '../../../components/Sidebar'
import TableScroller from '../../../components/TableScroller'
import { getContabilidadDiaria, aprobarRegistro } from '../../actions/contabilidad'
import { usdExacto, fechaCorta } from '../../../components/caja/formato'

const EMPRESAS = [{ id: 'altavia', nombre: 'Altavia' }, { id: 'ff', nombre: 'F&F' }]
const AVISO = { marginTop: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)' }

// Renglones del extracto que Zoho tiene sin registrar. Aprobar escribe en Zoho ese renglón y nada más.
function Cola({ cuenta }) {
  const [estado, setEstado] = useState({}) // id del renglón → 'enviando' | 'hecho' | texto del error
  if (!cuenta.cola?.length) return null
  const aprobar = async (l) => {
    setEstado((e) => ({ ...e, [l.id]: 'enviando' }))
    const r = await aprobarRegistro(cuenta.id, l.id, l.firma)
      .catch(() => ({ error: 'Se cortó la conexión. Revisa en Zoho si quedó hecho antes de reintentar.' }))
    setEstado((e) => ({ ...e, [l.id]: r?.ok ? 'hecho' : r?.error || 'No se pudo registrar.' }))
  }
  const titulo = `cola-${cuenta.id}`
  return (
    <>
      <h3 id={titulo} style={{ fontSize: 14, margin: '20px 0 0' }}>Por registrar en Zoho</h3>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>
        {cuenta.cola.length} renglones del extracto sin registrar, {cuenta.cola.filter((l) => l.firma).length} con propuesta. Nada se escribe en Zoho hasta que apruebes cada uno.
      </p>
      <TableScroller label={`Por registrar en Zoho, ${cuenta.nombre}`}>
        <table className="table" style={{ marginTop: 12 }} aria-labelledby={titulo}>
          <thead><tr><th>Fecha</th><th>Detalle</th><th>Monto</th><th>Propuesta</th><th>Acción</th></tr></thead>
          <tbody>
            {cuenta.cola.map((l) => {
              const e = estado[l.id]
              return (
                <tr key={l.id}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(l.fecha)}</td>
                  <td style={{ overflowWrap: 'anywhere', maxWidth: 280 }}>{l.detalle}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(l.monto)}</td>
                  <td style={{ minWidth: 220 }}>{l.propuesta || 'Sin propuesta todavía: se resuelve en Zoho'}</td>
                  <td style={{ minWidth: 130 }}>
                    {e === 'hecho' && <span role="status">✅ Registrado en Zoho</span>}
                    {e !== 'hecho' && l.firma && (
                      <button type="button" className="btn btn--primary" disabled={e === 'enviando'} onClick={() => aprobar(l)}>
                        {e === 'enviando' ? 'Registrando…' : 'Aprobar'}
                      </button>
                    )}
                    {e && e !== 'hecho' && e !== 'enviando' && <p role="alert" className="alert alert--error" style={{ marginTop: 8 }}>{e}</p>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </TableScroller>
    </>
  )
}

function Cuenta({ c }) {
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-label={c.nombre}>
      <h2 style={{ fontSize: 16, margin: 0 }}>{c.nombre}</h2>
      {c.error && <p role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{c.error}</p>}
      {!c.error && <>
        <p className="h-sub" style={{ margin: '6px 0 0' }}>
          {c.hasta ? `Extracto cargado hasta el ${fechaCorta(c.hasta)}` : 'Sin extracto cargado'} · {c.calzados} movimientos calzan con Zoho
          {c.enTransito > 0 && ` · ${c.enTransito} registros recientes de Zoho aún sin extracto que los cubra`}
        </p>
        {(c.atraso === null || c.atraso > 2) && (
          <p role="alert" className="alert" style={AVISO}>
            ⚠️ {c.atraso === null ? 'Esta cuenta no tiene extracto.' : `El extracto tiene ${c.atraso} días de atraso.`} Sube el más reciente en Curva 13 · Caja para revisar hasta ayer.
          </p>
        )}
        {c.pendientes.length === 0
          ? <p role="status" style={{ marginTop: 12 }}>✅ Todo lo del extracto de Caja está en Zoho y todo lo de Zoho está en el extracto.</p>
          : (
            <TableScroller label={`Pendientes de ${c.nombre}`}>
              <table className="table" style={{ marginTop: 12 }}>
                <thead><tr><th>Fecha</th><th>Dónde está</th><th>Detalle</th><th>Monto</th><th>Qué pasa</th></tr></thead>
                <tbody>
                  {c.pendientes.map((p) => (
                    <tr key={p.clave}>
                      <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(p.fecha)}</td>
                      <td>{p.lado === 'banco' ? 'Banco' : 'Zoho'}</td>
                      <td style={{ overflowWrap: 'anywhere', maxWidth: 320 }}>{p.detalle}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(p.monto)}</td>
                      <td style={{ minWidth: 200 }}>{p.motivo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroller>
          )}
        <Cola cuenta={c} />
      </>}
    </section>
  )
}

function Facturas({ f }) {
  const sinAdjunto = f?.lista?.filter((b) => !b.adjunto).length || 0
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby="contabilidad-facturas">
      <h2 id="contabilidad-facturas" style={{ fontSize: 16, margin: 0 }}>Facturas de proveedor por pagar en Zoho</h2>
      {f?.error && <p role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{f.error}</p>}
      {f?.lista && (f.lista.length === 0
        ? <p role="status" style={{ marginTop: 12 }}>✅ No hay facturas de proveedor por pagar.</p>
        : <>
          <p className="h-sub" style={{ margin: '6px 0 0' }}>
            {f.lista.length} facturas por {usdExacto(f.total)}; ya vencido: {usdExacto(f.vencido)}. Si alguna ya se pagó, falta registrar el pago en Zoho.
          </p>
          {sinAdjunto > 0 && <p role="alert" className="alert" style={AVISO}>⚠️ {sinAdjunto} facturas no tienen el comprobante adjunto en Zoho.</p>}
          <TableScroller label="Facturas de proveedor por pagar">
            <table className="table" style={{ marginTop: 12 }}>
              <thead><tr><th>Vence</th><th>Proveedor</th><th>Factura</th><th>Saldo</th><th>Estado</th></tr></thead>
              <tbody>
                {f.lista.map((b) => (
                  <tr key={b.id}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(b.vencimiento)}</td>
                    <td style={{ minWidth: 160 }}>{b.proveedor}</td>
                    <td style={{ overflowWrap: 'anywhere' }}>{b.numero}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(b.saldo)}</td>
                    <td style={{ minWidth: 150 }}>{b.vencida ? 'Vencida' : 'Por vencer'}{!b.adjunto && ' · sin comprobante'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>
        </>)}
    </section>
  )
}

// Efectivo cobrado en los centros que todavía no llega al banco, según Zoho.
function Efectivo({ e }) {
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby="contabilidad-efectivo">
      <h2 id="contabilidad-efectivo" style={{ fontSize: 16, margin: 0 }}>Efectivo sin depositar</h2>
      {e?.error && <p role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{e.error}</p>}
      {e?.negativas?.map((c) => (
        <p key={c.nombre} role="alert" className="alert" style={AVISO}>
          ⚠️ {c.nombre} está en {usdExacto(c.saldo)}: una caja no puede quedar en negativo; hay gastos registrados sin su reposición.
        </p>
      ))}
      {e?.fondos && (e.fondos.length === 0
        ? <p role="status" style={{ marginTop: 12 }}>✅ No hay efectivo pendiente de depositar.</p>
        : (
          <TableScroller label="Efectivo sin depositar por centro">
            <table className="table" style={{ marginTop: 12 }}>
              <thead><tr><th>Cuenta</th><th>Sin depositar</th><th>Último depósito al banco</th><th>Cobrado desde entonces</th><th>De antes</th></tr></thead>
              <tbody>
                {e.fondos.map((f) => (
                  <tr key={f.id}>
                    <td style={{ minWidth: 160 }}>{f.nombre}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(f.saldo)}</td>
                    <td style={{ minWidth: 150 }}>{f.deposito ? `${fechaCorta(f.deposito.fecha)} · ${usdExacto(f.deposito.monto)}` : 'Ninguno en 60 días'}</td>
                    <td style={{ minWidth: 190 }}>
                      {f.cobros === 0 ? 'Nada' : `${usdExacto(f.cobrado)} en ${f.cobros} cobros; el más viejo, hace ${f.dias} días`}
                    </td>
                    <td style={{ minWidth: 150 }}>{f.anterior > 0 ? `${usdExacto(f.anterior)} siguen sin depositar` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>
        ))}
    </section>
  )
}

// Lo que ya se aprobó y quedó registrado en Zoho: quién, cuándo y qué.
function Aprobados({ lista }) {
  if (!lista.length) return null
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby="contabilidad-aprobados">
      <h2 id="contabilidad-aprobados" style={{ fontSize: 16, margin: 0 }}>Aprobado en los últimos 7 días</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>{lista.length} renglones registrados en Zoho desde esta pantalla.</p>
      <TableScroller label="Aprobado en los últimos 7 días">
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>Aprobado</th><th>Quién</th><th>Cuenta</th><th>Renglón del banco</th><th>Monto</th><th>Qué se registró</th></tr></thead>
          <tbody>
            {lista.map((a) => (
              <tr key={a.id}>
                <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(a.dia)} · {a.hora}</td>
                <td style={{ minWidth: 130 }}>{a.quien}</td>
                <td style={{ minWidth: 110 }}>{a.cuenta}</td>
                <td style={{ overflowWrap: 'anywhere', maxWidth: 260 }}>{fechaCorta(a.fecha)} · {a.detalle}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(a.monto)}</td>
                <td style={{ minWidth: 220 }}>{a.registro}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    </section>
  )
}

// Vencimientos legales y fiscales de Panamá y Venezuela. KPI avisa; presentar y firmar es de un profesional.
function Obligaciones({ o }) {
  if (!o) return null
  const quien = (x) => x.quien || <strong style={{ color: 'var(--bad-text, #B3261E)' }}>Sin responsable</strong>
  const detalle = (x) => <>{x.nombre}{x.nota && <span className="h-sub"> · {x.nota}</span>}{!x.seguro && <span className="h-sub"> · por confirmar</span>}</>
  const sinDueno = new Set([...o.proximos, ...o.sinFecha].filter((x) => !x.quien).map((x) => x.pais + x.nombre)).size
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby="contabilidad-obligaciones">
      <h2 id="contabilidad-obligaciones" style={{ fontSize: 16, margin: 0 }}>Obligaciones legales y fiscales</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>
        Lo que vence hasta el {fechaCorta(o.hasta)} en Panamá y Venezuela. Es un mapa para validar con un contador y un abogado: las fechas no descuentan feriados ni prórrogas.
      </p>
      {sinDueno > 0 && <p role="alert" className="alert" style={AVISO}>⚠️ {sinDueno} obligaciones no tienen responsable hoy.</p>}
      <TableScroller label="Próximos vencimientos legales y fiscales">
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>Vence</th><th>País</th><th>Obligación</th><th>Quién la hace hoy</th><th>Si se incumple</th></tr></thead>
          <tbody>
            {o.proximos.map((x) => (
              <tr key={x.fecha + x.pais + x.nombre}>
                <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(x.fecha)}</td>
                <td>{x.pais}</td>
                <td style={{ minWidth: 240 }}>{detalle(x)}</td>
                <td style={{ minWidth: 130 }}>{quien(x)}</td>
                <td style={{ minWidth: 200 }}>{x.multa}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
      <h3 style={{ fontSize: 14, margin: '20px 0 0' }}>Permanentes o sin fecha fija</h3>
      <TableScroller label="Obligaciones permanentes o sin fecha fija">
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>País</th><th>Obligación</th><th>Cuándo</th><th>Quién la hace hoy</th><th>Si se incumple</th></tr></thead>
          <tbody>
            {o.sinFecha.map((x) => (
              <tr key={x.pais + x.nombre}>
                <td>{x.pais}</td>
                <td style={{ minWidth: 220 }}>{detalle(x)}</td>
                <td style={{ minWidth: 220 }}>{x.cuando}</td>
                <td style={{ minWidth: 130 }}>{quien(x)}</td>
                <td style={{ minWidth: 200 }}>{x.multa}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    </section>
  )
}

export default function ContabilidadPage() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [empresa, setEmpresa] = useState('altavia')

  useEffect(() => {
    getContabilidadDiaria()
      .then((r) => { if (r?.error) setError(r.error); else setDatos(r) })
      .catch(() => setError('No se pudo cargar la revisión. Intenta de nuevo.'))
  }, [])

  const cuentas = datos ? datos.cuentas.filter((c) => c.empresa === empresa) : []
  const porRegistrar = (id) => datos.cuentas.filter((c) => c.empresa === id).reduce((n, c) => n + (c.cola?.length || 0), 0)

  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page">
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Finanzas · Altavia y F&amp;F</div>
            <h1 className="h-title">Contabilidad diaria</h1>
            <p className="h-sub">Pagos de clientes y de proveedores contra el banco, efectivo, facturas por pagar y vencimientos legales. Solo aparece lo que falta.</p>
          </div>
        </div>
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {!datos && !error && <p role="status">Cruzando el banco con Zoho… tarda unos segundos.</p>}
        {datos && <>
          <div role="group" aria-label="Empresa" style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
            {EMPRESAS.map((e) => (
              <button key={e.id} aria-pressed={empresa === e.id} type="button"
                className={`btn${empresa === e.id ? ' btn--primary' : ''}`} onClick={() => setEmpresa(e.id)}>
                {e.nombre} · {porRegistrar(e.id)} por registrar
              </button>
            ))}
          </div>
          <p className="h-sub" style={{ marginTop: 0 }}>Revisión desde el {fechaCorta(datos.desde)}. KPI propone; en Zoho solo se registra lo que se apruebe aquí.</p>
          {cuentas.map((c) => <Cuenta key={c.id} c={c} />)}
          <Efectivo e={datos.efectivo[empresa]} />
          <Facturas f={datos.facturas[empresa]} />
          <Aprobados lista={datos.aprobados.filter((a) => a.empresa === empresa)} />
          <Obligaciones o={datos.obligaciones} />
        </>}
      </main>
    </div>
  )
}
