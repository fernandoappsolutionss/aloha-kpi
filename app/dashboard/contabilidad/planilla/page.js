'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import Sidebar from '../../../../components/Sidebar'
import ContabilidadNavigation from '../../../../components/ContabilidadNavigation'
import TableScroller from '../../../../components/TableScroller'
import { getPlanilla, subirNovedades } from '../../../actions/contabilidad'
import { usdExacto } from '../../../../components/caja/formato'

const AVISO = { background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)' }
const TARJETA = { padding: 20, marginBottom: 16 }
const DER = { textAlign: 'right', whiteSpace: 'nowrap' }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const clave = (p) => `${p.anio}-${p.mes}-${p.quincena}`
const nombre = (p) => `${p.quincena === 1 ? '1.ª' : '2.ª'} quincena de ${MESES[p.mes - 1]} ${p.anio}`

// Lo que paga una empresa en la quincena: su personal en la CSS y su personal de aseo por servicio profesional.
function Empresa({ g }) {
  const t = g.totales
  const conVac = t.vacaciones > 0, conDecimo = t.decimo > 0
  return (
    <section className="card" style={TARJETA} aria-label={`Planilla de ${g.fuente}`}>
      <h2 style={{ marginTop: 0 }}>{g.fuente}</h2>
      {g.colaboradores.length > 0 && (
        <>
          <p className="h-sub">Personal en la CSS · neto estimado {usdExacto(t.neto)}{g.porRevisar > 0 ? ` · ${g.porRevisar} con novedades por revisar` : ''}</p>
          <TableScroller label={`Personal en la CSS de ${g.fuente}`}>
            <table className="table">
              <thead><tr><th>Colaborador</th><th style={DER}>Salario quincenal</th>{conVac && <th style={DER}>Vacaciones</th>}{conDecimo && <th style={DER}>Décimo</th>}<th style={DER}>Bono KPI</th><th style={DER}>Seguro social</th><th style={DER}>Seguro educativo</th><th style={DER}>Renta</th><th style={DER}>Descuento directo</th><th style={DER}>Neto estimado</th><th>Novedades</th></tr></thead>
              <tbody>
                {g.colaboradores.map((c) => (
                  <tr key={c.nombre}>
                    <td><b>{c.nombre}</b><br /><span className="h-sub">{c.puesto} · {c.empresa}</span></td>
                    <td style={DER}>{usdExacto(c.trabajado)}</td>{conVac && <td style={DER}>{usdExacto(c.vacaciones)}</td>}{conDecimo && <td style={DER}>{usdExacto(c.decimo)}</td>}<td style={DER}>{usdExacto(c.bono)}</td>
                    <td style={DER}>−{usdExacto(c.seguroSocial)}</td><td style={DER}>−{usdExacto(c.seguroEducativo)}</td><td style={DER}>−{usdExacto(c.renta)}</td><td style={DER}>−{usdExacto(c.descuento)}</td>
                    <td style={DER}><b>{usdExacto(c.neto)}</b></td>
                    <td>{c.notas.map((n) => <div key={n}>{n}</div>)}{c.porRevisar.map((n) => <div key={n}>⚠️ {n}</div>)}{c.notas.length + c.porRevisar.length === 0 && '—'}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><th>Total</th><th style={DER}>{usdExacto(t.trabajado)}</th>{conVac && <th style={DER}>{usdExacto(t.vacaciones)}</th>}{conDecimo && <th style={DER}>{usdExacto(t.decimo)}</th>}<th style={DER}>{usdExacto(t.bono)}</th><th style={DER}>−{usdExacto(t.seguroSocial)}</th><th style={DER}>−{usdExacto(t.seguroEducativo)}</th><th style={DER}>−{usdExacto(t.renta)}</th><th style={DER}>−{usdExacto(t.descuento)}</th><th style={DER}>{usdExacto(t.neto)}</th><th /></tr></tfoot>
            </table>
          </TableScroller>
        </>
      )}
      {g.servicios.length > 0 && (
        <>
          <p className="h-sub" style={{ marginTop: 16 }}>Servicio profesional (aseo por rutinas) · {usdExacto(t.servicios)}</p>
          <TableScroller label={`Servicio profesional de ${g.fuente}`}>
            <table className="table">
              <thead><tr><th>Persona</th><th>Centro</th><th style={DER}>Rutinas</th><th style={DER}>Monto</th></tr></thead>
              <tbody>{g.servicios.map((s) => <tr key={s.nombre}><td><b>{s.nombre}</b><br /><span className="h-sub">{s.puesto}</span></td><td>{s.centro}</td><td style={DER}>{s.rutinas}</td><td style={DER}>{usdExacto(s.monto)}</td></tr>)}</tbody>
            </table>
          </TableScroller>
        </>
      )}
    </section>
  )
}

// Planilla quincenal: se sube el Excel de novedades y KPI arma el borrador para compararlo con el de Servatec.
export default function PlanillaPage() {
  const input = useRef(null)
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [estado, setEstado] = useState('')
  const [ocupado, setOcupado] = useState(false)

  const cargar = useCallback((periodo) => getPlanilla(periodo)
    .then((r) => { if (r?.error) setError(r.error); else { setError(''); setDatos(r) } })
    .catch(() => setError('No se pudo cargar la planilla. Intenta de nuevo.')), [])
  useEffect(() => { cargar() }, [cargar])

  async function subir(file) {
    setError(''); setEstado('Leyendo el Excel…'); setOcupado(true)
    try {
      const fd = new FormData(); fd.set('archivo', file)
      const r = await subirNovedades(fd)
      if (r?.error) { setEstado(''); setError(r.error); return }
      setEstado(`✅ Guardada la ${nombre(r.periodo)}: ${r.colaboradores} en la CSS y ${r.servicios} por servicio profesional.${r.fuera ? ` ${r.fuera} de V&A no ${r.fuera === 1 ? 'entró' : 'entraron'}.` : ''}`)
      await cargar(r.periodo)
    } catch {
      setEstado(''); setError('No se pudo subir el Excel. Intenta de nuevo.')
    } finally {
      setOcupado(false)
      if (input.current) input.current.value = ''
    }
  }

  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · Planilla</div>
            <h1 className="h-title">Planilla quincenal</h1>
            <p className="h-sub">Sube el Excel de novedades de la quincena, el mismo que se envía tres días antes del 15 y del 30. KPI arma el borrador de lo que le toca a cada persona.</p>
          </div>
        </div>
        <section className="card" style={TARJETA} aria-labelledby="planilla-subir">
          <h2 id="planilla-subir" style={{ marginTop: 0 }}>Subir novedades</h2>
          <label style={{ display: 'grid', gap: 6, maxWidth: '100%' }}>
            <span className="label">Excel de novedades (.xlsx)</span>
            <input ref={input} type="file" accept=".xlsx" disabled={ocupado} style={{ fontSize: 16, maxWidth: '100%' }}
              onChange={(e) => e.target.files?.[0] && subir(e.target.files[0])} />
          </label>
          <p className="h-sub" style={{ marginBottom: 0 }}>Si subes otra vez la misma quincena, reemplaza la anterior: así se corrige. El personal de V&A (Condado del Rey) no entra aunque venga en el Excel: esa empresa no se lleva en KPI.</p>
          {estado && <p role="status">{estado}</p>}
          {error && <p role="alert" className="alert alert--error">{error}</p>}
        </section>
        {!datos && !error && <p role="status">Cargando la planilla…</p>}
        {datos && !datos.periodo && <p className="card" style={TARJETA}>Todavía no hay ninguna quincena cargada. Sube el Excel de novedades para ver el borrador.</p>}
        {datos?.periodo && (
          <>
            <label style={{ display: 'grid', gap: 4, marginBottom: 16, maxWidth: 360 }}>
              <span className="label">Quincena</span>
              <select className="input" value={clave(datos.periodo)} onChange={(e) => cargar(datos.quincenas.find((q) => clave(q) === e.target.value))}>
                {datos.quincenas.map((q) => <option key={clave(q)} value={clave(q)}>{nombre(q)} · subió {q.quien}</option>)}
              </select>
            </label>
            <p role="note" className="alert" style={{ ...AVISO, marginBottom: 16 }}>
              Es un borrador para comparar con la planilla de Servatec, no una orden de pago. Calcula el salario de la quincena, el seguro social (9,75 %), el seguro educativo (1,25 %), la renta y los descuentos directos. También las vacaciones, las incapacidades y la partida del décimo, si la columna «Novedad» del Excel las trae con sus fechas.
            </p>
            <details className="card" style={TARJETA}>
              <summary><b>Cómo escribir las novedades para que KPI las calcule</b></summary>
              <ul style={{ lineHeight: 1.6, marginBottom: 0 }}>
                <li><b>Vacaciones 7-19 dic</b> (o «Vacaciones del 28 de diciembre al 10 de enero»): se pagan completas por adelantado en esa quincena, y los días de descanso no se vuelven a pagar en la siguiente. Avísalas en la quincena anterior a la salida.</li>
                <li><b>Incapacidad 3-5 dic</b>: la paga la empresa, del fondo de 18 días al año que tiene cada persona. KPI no lleva ese saldo: revísalo.</li>
                <li><b>Incapacidad CSS 3-5 dic</b>: el fondo ya se agotó; esos días los paga la CSS y se descuentan de la quincena.</li>
                <li><b>Décimo</b>: sale solo en la primera quincena de abril, agosto y diciembre, con el 7,25 % de seguro social y su renta. Si KPI no tiene las ocho quincenas del periodo, pone un tercio del salario y lo marca para revisar.</li>
                <li>Varias novedades van separadas por punto y coma. Lo que KPI no entienda queda con ⚠️ y no se calcula.</li>
                <li>La planilla cuenta meses de 30 días. La vacación se paga al salario de hoy; si la persona tuvo bonos o comisiones, la ley pide el promedio de los últimos once meses cuando es mayor.</li>
              </ul>
            </details>
            {datos.grupos.map((g) => <Empresa key={g.fuente} g={g} />)}
          </>
        )}
      </main>
    </div>
  )
}
