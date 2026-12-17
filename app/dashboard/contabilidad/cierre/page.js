'use client'
import { useEffect, useState } from 'react'
import Sidebar from '../../../../components/Sidebar'
import ContabilidadNavigation from '../../../../components/ContabilidadNavigation'
import TableScroller from '../../../../components/TableScroller'
import { getCierreMensual } from '../../../actions/contabilidad'
import { mesAnterior } from '../../../../lib/contabilidad/cierre.mjs'
import { usdExacto, fechaCorta } from '../../../../components/caja/formato'

const EMPRESAS = [{ id: 'altavia', nombre: 'Altavia' }, { id: 'ff', nombre: 'F&F' }]
const AVISO = { marginTop: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)' }
const TARJETA = { padding: 20, marginBottom: 16 }
const mesActual = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' }).slice(0, 7)
const nombreMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-PA', { month: 'long', year: 'numeric', timeZone: 'UTC' })

// Banco contra libros al cierre del mes. Cuadra cuando las partidas del mes explican toda la diferencia.
function Banco({ b, hasta }) {
  const sinSaldo = b.diferencia === null
  const cuadra = !sinSaldo && Math.abs(b.porExplicar) < 0.01
  return (
    <div style={{ marginTop: 16 }}>
      <h3 style={{ fontSize: 15, margin: 0 }}>{b.nombre} · {sinSaldo ? 'sin saldo para comparar' : cuadra ? '✅ conciliada' : '⚠️ con diferencia por explicar'}</h3>
      {b.extractoHasta < hasta && <p role="alert" className="alert" style={AVISO}>⚠️ El extracto cargado llega hasta el {fechaCorta(b.extractoHasta)}. Falta cargar el resto del mes en Caja.</p>}
      {sinSaldo
        ? <p className="h-sub" style={{ margin: '6px 0 0' }}>{b.saldoBanco === null ? 'Caja no tiene un saldo del banco para esta cuenta.' : 'Zoho no muestra esta cuenta en el balance.'}</p>
        : <TableScroller label={`Conciliación de ${b.nombre}`}>
          <table className="table" style={{ marginTop: 12 }}>
            <tbody>
              <tr><th scope="row">Saldo según el banco</th><td style={{ whiteSpace: 'nowrap' }}>{usdExacto(b.saldoBanco)}</td></tr>
              <tr><th scope="row">Saldo según Zoho</th><td style={{ whiteSpace: 'nowrap' }}>{usdExacto(b.saldoLibros)}</td></tr>
              <tr><th scope="row">Diferencia</th><td style={{ whiteSpace: 'nowrap' }}>{usdExacto(b.diferencia)}</td></tr>
              <tr><th scope="row">Explicada por las partidas de este mes</th><td style={{ whiteSpace: 'nowrap' }}>{usdExacto(b.delMes)}</td></tr>
              <tr><th scope="row">Por explicar (viene de meses anteriores)</th><td style={{ whiteSpace: 'nowrap' }}><strong>{usdExacto(b.porExplicar)}</strong></td></tr>
            </tbody>
          </table>
        </TableScroller>}
      {b.partidas.length > 0 && (
        <TableScroller label={`Partidas sin conciliar de ${b.nombre}`}>
          <table className="table" style={{ marginTop: 12 }}>
            <thead><tr><th>Fecha</th><th>Dónde está</th><th>Detalle</th><th>Monto</th></tr></thead>
            <tbody>
              {b.partidas.map((p) => (
                <tr key={p.clave}>
                  <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(p.fecha)}</td>
                  <td style={{ minWidth: 150 }}>{p.lado === 'banco' ? 'En el banco, falta en Zoho' : 'En Zoho, falta en el banco'}</td>
                  <td style={{ overflowWrap: 'anywhere', maxWidth: 320 }}>{p.detalle}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(p.monto)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>
      )}
    </div>
  )
}

// Estado de resultados o balance, tal como lo da Zoho: grupos, cuentas con saldo y totales.
function Informe({ id, titulo, nota, lista }) {
  return (
    <section className="card" style={TARJETA} aria-labelledby={id}>
      <h2 id={id} style={{ fontSize: 16, margin: 0 }}>{titulo}</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>{nota}</p>
      <TableScroller label={titulo}>
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>Cuenta</th><th>Monto</th></tr></thead>
          <tbody>
            {lista.map((f, i) => (
              <tr key={i}>
                <td style={{ paddingLeft: 12 + f.nivel * 18, fontWeight: f.grupo ? 600 : 400, minWidth: 220 }}>{f.nivel === 0 ? `Total · ${f.nombre}` : f.nombre}</td>
                <td style={{ whiteSpace: 'nowrap', fontWeight: f.grupo ? 600 : 400 }}>{usdExacto(f.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroller>
    </section>
  )
}

function Depreciacion({ d }) {
  return (
    <section className="card" style={TARJETA} aria-labelledby="cierre-depreciacion">
      <h2 id="cierre-depreciacion" style={{ fontSize: 16, margin: 0 }}>Depreciación y amortización</h2>
      {d.faltan.length > 0 && (
        <p role="alert" className="alert" style={AVISO}>
          ⚠️ El mes anterior se registraron y este mes no: {d.faltan.map((a) => `${a.nota} (${usdExacto(a.total)})`).join('; ')}.
        </p>
      )}
      {d.asientos.length === 0
        ? <p role="status" style={{ marginTop: 12 }}>Este mes no hay asientos de depreciación ni de amortización en Zoho. Si la empresa tiene activos fijos con saldo en el balance, falta registrarlos.</p>
        : <>
          <p className="h-sub" style={{ margin: '6px 0 0' }}>{d.asientos.length} asientos por {usdExacto(d.total)}.</p>
          <TableScroller label="Asientos de depreciación del mes">
            <table className="table" style={{ marginTop: 12 }}>
              <thead><tr><th>Fecha</th><th>Asiento</th><th>Monto</th></tr></thead>
              <tbody>
                {d.asientos.map((a, i) => (
                  <tr key={i}>
                    <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(a.fecha)}</td>
                    <td style={{ minWidth: 220 }}>{a.nota}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(a.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroller>
        </>}
    </section>
  )
}

// Cierre mensual: conciliación bancaria, informes financieros y depreciación de un mes. Solo lectura.
export default function CierreMensualPage() {
  const [mes, setMes] = useState(() => mesAnterior(mesActual()))
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [empresa, setEmpresa] = useState('altavia')

  useEffect(() => {
    let vigente = true
    setDatos(null); setError('')
    getCierreMensual(mes)
      .then((r) => { if (!vigente) return; if (r?.error) setError(r.error); else setDatos(r) })
      .catch(() => vigente && setError('No se pudo cargar el cierre. Intenta de nuevo.'))
    return () => { vigente = false }
  }, [mes])

  const e = datos?.empresas[empresa]
  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · Altavia y F&amp;F</div>
            <h1 className="h-title">Cierre mensual</h1>
            <p className="h-sub">Conciliación bancaria, estado de resultados, balance y depreciación del mes, con los datos de Zoho. Solo consulta: aquí nada se registra.</p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: 4 }}>
            <span className="label">Mes</span>
            <input className="input" type="month" value={mes} max={mesActual()} onChange={(ev) => ev.target.value && setMes(ev.target.value)} />
          </label>
          <div role="group" aria-label="Empresa" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {EMPRESAS.map((x) => (
              <button key={x.id} aria-pressed={empresa === x.id} type="button"
                className={`btn${empresa === x.id ? ' btn--primary' : ''}`} onClick={() => setEmpresa(x.id)}>{x.nombre}</button>
            ))}
          </div>
        </div>
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {!datos && !error && <p role="status">Leyendo los informes de Zoho… tarda unos segundos.</p>}
        {datos && <>
          <p className="h-sub" style={{ marginTop: 0 }}>
            {nombreMes(datos.mes)}, del {fechaCorta(datos.desde)} al {fechaCorta(datos.hasta)}.{datos.parcial && ' El mes no ha terminado: las cifras son parciales.'}
          </p>
          {e.error && <p role="alert" className="alert alert--error">{e.error}</p>}
          {!e.error && <>
            <section className="card" style={TARJETA} aria-labelledby="cierre-bancos">
              <h2 id="cierre-bancos" style={{ fontSize: 16, margin: 0 }}>Conciliación bancaria</h2>
              <p className="h-sub" style={{ margin: '6px 0 0' }}>El saldo del banco sale de los extractos cargados en Caja; el de Zoho, de su balance al cierre.</p>
              {e.bancos.map((b) => <Banco key={b.id} b={b} hasta={datos.hasta} />)}
            </section>
            <Informe id="cierre-resultados" titulo="Estado de resultados" nota="Ingresos y gastos del mes, según Zoho." lista={e.resultados} />
            <Informe id="cierre-balance" titulo="Balance general" nota="Activos, pasivo y capital al cierre, según Zoho." lista={e.balance} />
            <Depreciacion d={e.depreciacion} />
          </>}
        </>}
      </main>
    </div>
  )
}
