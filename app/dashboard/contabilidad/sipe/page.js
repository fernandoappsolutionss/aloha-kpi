'use client'
import { useCallback, useEffect, useState } from 'react'
import Sidebar from '../../../../components/Sidebar'
import ContabilidadNavigation from '../../../../components/ContabilidadNavigation'
import TableScroller from '../../../../components/TableScroller'
import { getPlanillaMensual } from '../../../actions/contabilidad'
import { usdExacto } from '../../../../components/caja/formato'

const AVISO = { background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)', marginBottom: 16 }
const TARJETA = { padding: 20, marginBottom: 16 }
const DER = { textAlign: 'right', whiteSpace: 'nowrap' }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (m) => `${MESES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`

// El personal que una empresa tiene en su planilla. Cada columna dice dónde va: la letra es la columna del
// Excel del SIPE y el número, la casilla del Informe 03.
function Empleador({ e, conDecimo }) {
  const t = e.totales
  return (
    <section className="card" style={TARJETA} aria-label={`Planilla del mes de ${e.empresa}`}>
      <h2 style={{ marginTop: 0 }}>{e.empresa}</h2>
      <p className="h-sub">{e.personas.length} {e.personas.length === 1 ? 'persona' : 'personas'} en la CSS</p>
      <TableScroller label={`Planilla del mes de ${e.empresa}`}>
        <table className="table">
          <thead>
            <tr>
              <th>Cédula</th><th>Nombre</th>
              <th style={DER}>Sueldo<br /><span className="h-sub">SIPE F · Informe 03 casilla 8</span></th>
              <th style={DER}>Impuesto sobre la renta<br /><span className="h-sub">SIPE H · casilla 28</span></th>
              {conDecimo && <th style={DER}>Décimo tercer mes<br /><span className="h-sub">SIPE I · casilla 16</span></th>}
              <th style={DER}>Bonificaciones<br /><span className="h-sub">SIPE L · casilla 12</span></th>
              <th>Por revisar</th>
            </tr>
          </thead>
          <tbody>
            {e.personas.map((p) => (
              <tr key={p.cedula || p.nombre}>
                <td style={{ whiteSpace: 'nowrap' }}>{p.cedula || '—'}</td><td><b>{p.nombre}</b></td>
                <td style={DER}>{usdExacto(p.sueldo)}</td><td style={DER}>{usdExacto(p.renta)}</td>
                {conDecimo && <td style={DER}>{usdExacto(p.decimo)}</td>}
                <td style={DER}>{usdExacto(p.bonificaciones)}</td>
                <td>{p.porRevisar.length ? `⚠️ ${p.porRevisar.join(' · ')}` : '—'}</td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr><th colSpan={2}>Total</th><th style={DER}>{usdExacto(t.sueldo)}</th><th style={DER}>{usdExacto(t.renta)}</th>{conDecimo && <th style={DER}>{usdExacto(t.decimo)}</th>}<th style={DER}>{usdExacto(t.bonificaciones)}</th><th /></tr></tfoot>
        </table>
      </TableScroller>
    </section>
  )
}

// SIPE de la CSS e Informe 03 de la DGI: KPI suma las quincenas del mes y deja los números por persona.
// Presentarlos en los portales lo hace una persona con su usuario.
export default function SipePage() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')

  const cargar = useCallback((mes) => getPlanillaMensual(mes)
    .then((r) => { if (r?.error) setError(r.error); else { setError(''); setDatos(r) } })
    .catch(() => setError('No se pudo cargar el mes. Intenta de nuevo.')), [])
  useEffect(() => { cargar() }, [cargar])

  const falta = datos?.mes && !datos.completo ? (datos.quincenas[0] === 1 ? '2.ª' : '1.ª') : ''
  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · SIPE e Informe 03</div>
            <h1 className="h-title">SIPE e Informe 03</h1>
            <p className="h-sub">Lo que ganó cada persona en el mes y la renta que se le retuvo, por la empresa que la tiene en planilla. Son los números para la planilla de la CSS (SIPE) y para el Informe 03 de la DGI. KPI los prepara; presentarlos en cada portal lo hace una persona con su usuario.</p>
          </div>
        </div>
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {!datos && !error && <p role="status">Cargando el mes…</p>}
        {datos && !datos.mes && <p className="card" style={TARJETA}>Todavía no hay ninguna quincena cargada. Sube el Excel de novedades en «Planilla» y aquí saldrá el mes.</p>}
        {datos?.mes && (
          <>
            <label style={{ display: 'grid', gap: 4, marginBottom: 16, maxWidth: 360 }}>
              <span className="label">Mes</span>
              <select className="input" value={datos.mes} onChange={(e) => cargar(e.target.value)}>
                {datos.meses.map((m) => <option key={m} value={m}>{nombreMes(m)}</option>)}
              </select>
            </label>
            {falta && <p role="note" className="alert" style={AVISO}>⚠️ Falta subir la {falta} quincena de {nombreMes(datos.mes)}: estos números están incompletos. No presentes el mes hasta tener las dos.</p>}
            {datos.conDecimo && <p role="note" className="alert" style={AVISO}>Este mes se pagó una partida del décimo. La columna «Décimo tercer mes» sale de la primera quincena: lo ganado en el periodo entre doce, o un tercio del salario si KPI no tiene las ocho quincenas (en ese caso sale en «Por revisar»). La renta ya incluye la parte del décimo.</p>}
            {datos.fuera > 0 && <p role="note" className="alert" style={AVISO}>En el Excel de novedades {datos.fuera === 1 ? 'venía 1 persona' : `venían ${datos.fuera} personas`} de V&A que KPI no guarda. Si {datos.fuera === 1 ? 'está' : 'están'} en la planilla de una de estas empresas, {datos.fuera === 1 ? 'añádela' : 'añádelas'} a mano en el portal.</p>}
            <p role="note" className="alert" style={AVISO}>Son los montos del borrador de Planilla. El sueldo incluye las vacaciones pagadas y descuenta los días de incapacidad que paga la CSS. Las horas extra no se calculan: revisa a quien tenga algo en «Por revisar» y compara con lo que de verdad se pagó antes de presentar.</p>
            {datos.empleadores.map((e) => <Empleador key={e.empresa} e={e} conDecimo={datos.conDecimo} />)}
            <section className="card" style={TARJETA} aria-labelledby="sipe-pasos">
              <h2 id="sipe-pasos" style={{ marginTop: 0 }}>Cómo se presenta</h2>
              <h3>1. Planilla de la CSS (SIPE)</h3>
              <ol>
                <li>Entra al SIPE con el usuario de la empresa: Ingresos → Planillas → Planilla regular → Cargar archivo.</li>
                <li>Pulsa «Exportar planilla». Baja un Excel con el personal que la CSS tiene registrado.</li>
                <li>Busca a cada persona por su cédula y escribe sus montos en la columna que indica esta tabla (F, H, I, L).</li>
                <li>Guarda el Excel sin cambiarle el formato (.xlsx), pulsa «Seleccionar archivo» y súbelo.</li>
                <li>Si salen errores, corrígelos y vuelve a subirlo. Cuando no salga ninguno, pulsa «Cargar» y comprueba que los totales coinciden con los de esta pantalla.</li>
              </ol>
              <h3>2. Informe 03 de la DGI</h3>
              <ol>
                <li>Se presenta después de la planilla de la CSS, en la fecha del calendario de la DGI.</li>
                <li>Entra a e-Tax 2.0: Declaraciones juradas y documentos → Presentar informes → «Descargar formulario». El Excel ya trae lo que se declaró en la CSS.</li>
                <li>Compara cada persona con esta tabla (casillas 8, 12, 16 y 28). No cambies las columnas que tienen fórmula.</li>
                <li>La cédula lleva su dígito verificador; un pasaporte se escribe con «PAS» delante.</li>
                <li>El archivo se llama Informe03_(RUC de la empresa)_{datos.mes.replace('-', '')} y se sube como original; una corrección posterior se sube como rectificativa.</li>
                {datos.mes.endsWith('-12') && <li>En diciembre se llenan además las deducciones de cada persona (casillas 19 a 23: declaración conjunta, intereses hipotecarios y educativos, primas de seguro y fondo de jubilación). KPI no las conoce: pídeselas al personal.</li>}
              </ol>
            </section>
          </>
        )}
      </main>
    </div>
  )
}
