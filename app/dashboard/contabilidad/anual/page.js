'use client'
import { useEffect, useState } from 'react'
import Sidebar from '../../../../components/Sidebar'
import ContabilidadNavigation from '../../../../components/ContabilidadNavigation'
import TableScroller from '../../../../components/TableScroller'
import Informe from '../../../../components/InformeZoho'
import { getPaqueteAnual, getIngresosPorCentro } from '../../../actions/contabilidad'
import { usdExacto, fechaCorta } from '../../../../components/caja/formato'

const EMPRESAS = [{ id: 'altavia', nombre: 'Altavia' }, { id: 'ff', nombre: 'F&F' }]
const AVISO = { marginTop: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)' }
const TARJETA = { padding: 20, marginBottom: 16 }
const DER = { textAlign: 'right', whiteSpace: 'nowrap' }
const hoyPanama = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' })
const nombreMes = (mes) => new Date(`${mes}-15T12:00:00Z`).toLocaleDateString('es-PA', { month: 'long', timeZone: 'UTC' })
const ESTADO = { sin_cerrar: '⚠️ Sin cerrar', en_curso: 'En curso', futuro: '—' }

// Los doce meses: cuáles quedaron cerrados en Cierre mensual, con su depreciación y lo que se anotó pendiente.
function Meses({ e }) {
  return (
    <section className="card" style={TARJETA} aria-labelledby="anual-meses">
      <h2 id="anual-meses" style={{ fontSize: 16, margin: 0 }}>Cierres mensuales del año</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>Lo que quedó guardado al cerrar cada mes en Cierre mensual. La depreciación es la que estaba registrada en Zoho el día del cierre.</p>
      {e.sinCerrar > 0 && <p role="alert" className="alert" style={AVISO}>⚠️ {e.sinCerrar === 1 ? 'Hay 1 mes terminado sin cerrar.' : `Hay ${e.sinCerrar} meses terminados sin cerrar.`} Mientras no se cierren, nadie revisó su conciliación ni su depreciación.</p>}
      <TableScroller label="Cierres mensuales del año">
        <table className="table" style={{ marginTop: 12 }}>
          <thead><tr><th>Mes</th><th>Cierre</th><th style={DER}>Depreciación</th><th>Quedó pendiente</th></tr></thead>
          <tbody>
            {e.meses.map((m) => (
              <tr key={m.mes}>
                <th scope="row" style={{ textTransform: 'capitalize' }}>{nombreMes(m.mes)}</th>
                <td style={{ minWidth: 170 }}>{m.estado === 'cerrado' ? `✅ ${m.quien}, ${fechaCorta(m.dia)}` : ESTADO[m.estado]}</td>
                <td style={DER}>{m.estado === 'cerrado' ? usdExacto(m.depreciacion) : '—'}</td>
                <td style={{ minWidth: 220 }}>{m.pendientes?.length ? m.pendientes.join(' · ') : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th colSpan={2}>Depreciación de los meses cerrados</th><th style={DER}>{usdExacto(e.depreciacion)}</th><th /></tr></tfoot>
        </table>
      </TableScroller>
    </section>
  )
}

// Banco contra libros al 31 de diciembre: es la conciliación que se guardó al cerrar diciembre.
function Bancos({ bancos }) {
  return (
    <section className="card" style={TARJETA} aria-labelledby="anual-bancos">
      <h2 id="anual-bancos" style={{ fontSize: 16, margin: 0 }}>Conciliación bancaria al 31 de diciembre</h2>
      {!bancos
        ? <p role="status" style={{ margin: '8px 0 0' }}>Aparece cuando se cierre diciembre en Cierre mensual.</p>
        : <TableScroller label="Conciliación bancaria al 31 de diciembre">
          <table className="table" style={{ marginTop: 12 }}>
            <thead><tr><th>Cuenta</th><th style={DER}>Saldo según el banco</th><th style={DER}>Saldo según Zoho</th><th style={DER}>Diferencia</th><th style={DER}>Por explicar</th></tr></thead>
            <tbody>
              {bancos.map((b) => (
                <tr key={b.nombre}>
                  <th scope="row">{b.nombre}</th>
                  {b.diferencia === null
                    ? <td colSpan={4}>Sin saldo para comparar</td>
                    : <><td style={DER}>{usdExacto(b.saldoBanco)}</td><td style={DER}>{usdExacto(b.saldoLibros)}</td><td style={DER}>{usdExacto(b.diferencia)}</td><td style={DER}><strong>{usdExacto(b.porExplicar)}</strong></td></>}
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>}
    </section>
  )
}

// Declaración municipal: lo facturado en el año por centro. Se calcula a pedido porque lee todas las facturas del año.
function Ingresos({ r, calcular }) {
  const cargando = r === 'cargando'
  const listo = r && !cargando && !r.error
  return (
    <section className="card" style={TARJETA} aria-labelledby="anual-ingresos">
      <h2 id="anual-ingresos" style={{ fontSize: 16, margin: 0 }}>Ingresos por centro · declaración municipal</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>Suma de las facturas del año en Zoho, sin anuladas ni borradores. Cada centro declara en su municipio.</p>
      {!listo && <div className="doc-no-imprimir" style={{ marginTop: 12 }}>
        <button type="button" className="btn btn--primary" disabled={cargando} onClick={calcular}>Calcular ingresos por centro</button>
        <p className="h-sub" style={{ margin: '8px 0 0' }}>{cargando ? 'Leyendo las facturas del año en Zoho… puede tardar uno o dos minutos. No cierres la pantalla.' : 'KPI lee todas las facturas del año; puede tardar uno o dos minutos.'}</p>
      </div>}
      {r?.error && <p role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{r.error}</p>}
      {listo && <>
        {r.sinCentro.facturas > 0 && <p role="alert" className="alert" style={AVISO}>⚠️ {r.sinCentro.facturas} facturas por {usdExacto(r.sinCentro.total)} no dicen de qué centro son. Hay que repartirlas a mano antes de declarar.</p>}
        <TableScroller label="Ingresos del año por centro">
          <table className="table" style={{ marginTop: 12 }}>
            <thead><tr><th>Centro</th><th style={DER}>Facturas</th><th style={DER}>Facturado</th></tr></thead>
            <tbody>
              {r.centros.map((c) => <tr key={c.centroId}><th scope="row">{c.nombre}</th><td style={DER}>{c.facturas}</td><td style={DER}>{usdExacto(c.total)}</td></tr>)}
              {r.sinCentro.facturas > 0 && <tr><th scope="row">Sin centro identificado</th><td style={DER}>{r.sinCentro.facturas}</td><td style={DER}>{usdExacto(r.sinCentro.total)}</td></tr>}
            </tbody>
            <tfoot><tr><th>Total facturado</th><th style={DER}>{r.centros.reduce((s, c) => s + c.facturas, r.sinCentro.facturas)}</th><th style={DER}>{usdExacto(r.total)}</th></tr></tfoot>
          </table>
        </TableScroller>
        <p className="h-sub" style={{ margin: '8px 0 0' }}>No resta notas de crédito ni incluye ingresos que no salgan de una factura. Compara el total con los ingresos del estado de resultados de abajo; la diferencia la explica el contador.</p>
      </>}
    </section>
  )
}

// Paquete anual: lo que se le entrega al contador para la renta y los ingresos por centro para la declaración
// municipal. Nada de esta pantalla registra ni presenta: se imprime o se guarda como PDF.
export default function PaqueteAnualPage() {
  // De enero a marzo se prepara el año que acaba de terminar.
  const [anio, setAnio] = useState(() => { const h = hoyPanama(); return String(Number(h.slice(0, 4)) - (h.slice(5, 7) <= '03' ? 1 : 0)) })
  const [empresa, setEmpresa] = useState('altavia')
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [ingresos, setIngresos] = useState({})

  useEffect(() => {
    let vigente = true
    setDatos(null); setError(''); setIngresos({})
    getPaqueteAnual(anio)
      .then((r) => { if (!vigente) return; if (r?.error) setError(r.error); else setDatos(r) })
      .catch(() => vigente && setError('No se pudo cargar el paquete. Intenta de nuevo.'))
    return () => { vigente = false }
  }, [anio])

  const clave = `${anio}:${empresa}`
  const calcular = () => {
    setIngresos((v) => ({ ...v, [clave]: 'cargando' }))
    getIngresosPorCentro(empresa, anio)
      .then((r) => setIngresos((v) => ({ ...v, [clave]: r })))
      .catch(() => setIngresos((v) => ({ ...v, [clave]: { error: 'No se pudieron leer las facturas. Intenta de nuevo.' } })))
  }

  const esteAnio = Number(hoyPanama().slice(0, 4))
  const e = datos?.empresas[empresa]
  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page doc-imprimible">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · Altavia y F&amp;F</div>
            <h1 className="h-title">Paquete anual</h1>
            <p className="h-sub">Lo que necesita el contador para la declaración de renta, y los ingresos del año por centro para la declaración municipal. KPI no presenta nada: el paquete se imprime o se guarda como PDF.</p>
          </div>
        </div>
        <div className="doc-no-imprimir" style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap', alignItems: 'end' }}>
          <label style={{ display: 'grid', gap: 4 }}>
            <span className="label">Año</span>
            <select className="input" value={anio} onChange={(ev) => setAnio(ev.target.value)}>
              {[0, 1, 2].map((i) => <option key={i} value={String(esteAnio - i)}>{esteAnio - i}</option>)}
            </select>
          </label>
          <div role="group" aria-label="Empresa" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {EMPRESAS.map((x) => (
              <button key={x.id} aria-pressed={empresa === x.id} type="button"
                className={`btn${empresa === x.id ? ' btn--primary' : ''}`} onClick={() => setEmpresa(x.id)}>{x.nombre}</button>
            ))}
          </div>
          <button type="button" className="btn" onClick={() => window.print()}>Imprimir o guardar como PDF</button>
        </div>
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {!datos && !error && <p role="status">Leyendo los informes de Zoho… tarda unos segundos.</p>}
        {datos && <>
          <p className="h-sub" style={{ marginTop: 0 }}>
            {EMPRESAS.find((x) => x.id === empresa).nombre} · año {datos.anio}, del {fechaCorta(datos.desde)} al {fechaCorta(datos.hasta)}.{datos.parcial && ' El año no ha terminado: las cifras son parciales.'}
          </p>
          {e.error && <p role="alert" className="alert alert--error">{e.error}</p>}
          {!e.error && <>
            <Meses e={e} />
            <Bancos bancos={e.bancos} />
            <Ingresos r={ingresos[clave]} calcular={calcular} />
            <Informe id="anual-resultados" titulo="Estado de resultados del año" nota="Ingresos y gastos del año, según Zoho." lista={e.resultados} />
            <Informe id="anual-balance" titulo="Balance general" nota={`Activos, pasivo y capital al ${fechaCorta(datos.hasta)}, según Zoho.`} lista={e.balance} />
            <section className="card" style={TARJETA} aria-labelledby="anual-falta">
              <h2 id="anual-falta" style={{ fontSize: 16, margin: 0 }}>Lo que este paquete no trae</h2>
              <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
                <li>El cuadro de activos fijos con su depreciación por activo: Zoho solo guarda los asientos.</li>
                <li>La planilla del año (salarios, cuotas de la CSS y renta retenida): KPI tiene las quincenas desde diciembre de 2026.</li>
                <li>Movemedia: su contabilidad no está conectada a KPI.</li>
              </ul>
            </section>
          </>}
        </>}
      </main>
    </div>
  )
}
