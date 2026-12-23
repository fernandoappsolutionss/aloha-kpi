'use client'
import { useCallback, useEffect, useState } from 'react'
import Sidebar from '../../../../components/Sidebar'
import ContabilidadNavigation from '../../../../components/ContabilidadNavigation'
import { getPlanilla } from '../../../actions/contabilidad'
import { usdExacto } from '../../../../components/caja/formato'
import { carta, liquidacion, fechaLarga, CAUSAS } from '../../../../lib/contabilidad/personal.mjs'

const TARJETA = { padding: 20, marginBottom: 16 }
const DER = { textAlign: 'right', whiteSpace: 'nowrap' }
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const clave = (p) => `${p.anio}-${p.mes}-${p.quincena}`
const nombre = (p) => `${p.quincena === 1 ? '1.ª' : '2.ª'} quincena de ${MESES[p.mes - 1]} ${p.anio}`
const DOCUMENTOS = { comprobante: 'Comprobante de pago', trabajo: 'Carta de trabajo', preaviso: 'Carta de preaviso', despido: 'Carta de despido', liquidacion: 'Liquidación' }
// Lo que hay que escribir para cada documento: el Excel de novedades no lo trae.
const CAMPOS = {
  comprobante: [],
  trabajo: [['ingreso', 'Fecha de ingreso', 'date'], ['dirigida', 'Dirigida a', 'text'], ['firma', 'Quien firma', 'text'], ['cargo', 'Cargo de quien firma', 'text']],
  preaviso: [['salida', 'Último día de trabajo', 'date'], ['firma', 'Quien firma', 'text'], ['cargo', 'Cargo de quien firma', 'text']],
  despido: [['salida', 'Fecha del despido', 'date'], ['causa', 'Causa específica del despido', 'area'], ['firma', 'Quien firma', 'text'], ['cargo', 'Cargo de quien firma', 'text']],
  liquidacion: [['ingreso', 'Fecha de ingreso', 'date'], ['salida', 'Último día de trabajo', 'date'], ['motivo', 'Motivo de la salida', 'motivo'], ['vacacionesDesde', 'Sin tomar vacaciones desde', 'date'], ['salarioPendiente', 'Salario pendiente de pago', 'number']],
}
const OBLIGATORIOS = { comprobante: [], trabajo: ['ingreso'], preaviso: ['salida'], despido: ['salida', 'causa'], liquidacion: ['ingreso', 'salida'] }
const Fila = ({ texto, monto, fuerte }) => <tr><td>{fuerte ? <b>{texto}</b> : texto}</td><td style={DER}>{fuerte ? <b>{usdExacto(monto)}</b> : usdExacto(monto)}</td></tr>
const FIRMA = { marginTop: 48 }

function Comprobante({ p, periodo }) {
  return (
    <article className="doc-hoja" aria-label={`Comprobante de pago de ${p.nombre}`}>
      <h2 style={{ marginTop: 0 }}>{p.empresa}</h2>
      <p><b>Comprobante de pago</b> · {nombre(periodo)}</p>
      <p>{p.nombre} · Cédula {p.cedula} · {p.puesto}</p>
      {p.porRevisar.length > 0 && <p role="note" className="alert alert--warn doc-no-imprimir">⚠️ Por revisar antes de entregarlo: {p.porRevisar.join(' · ')}.</p>}
      {p.notas.map((n) => <p key={n} className="h-sub">{n}</p>)}
      <table>
        <tbody>
          <Fila texto="Salario de la quincena" monto={p.trabajado} />
          {p.vacaciones > 0 && <Fila texto="Vacaciones pagadas por adelantado" monto={p.vacaciones} />}
          {p.decimo > 0 && <Fila texto="Décimo tercer mes (partida)" monto={p.decimo} />}
          {p.bono > 0 && <Fila texto="Bono" monto={p.bono} />}
          <Fila texto={p.decimo > 0 ? 'Seguro social (9,75 %; 7,25 % del décimo)' : 'Seguro social (9,75 %)'} monto={-p.seguroSocial} />
          <Fila texto="Seguro educativo (1,25 %)" monto={-p.seguroEducativo} />
          <Fila texto="Impuesto sobre la renta" monto={-p.renta} />
          {p.descuento > 0 && <Fila texto="Descuentos directos" monto={-p.descuento} />}
          <Fila texto="Neto a recibir" monto={p.neto} fuerte />
        </tbody>
      </table>
      <p style={FIRMA}>Recibí conforme: ______________________________ &nbsp; Fecha: ______________</p>
    </article>
  )
}

function Carta({ tipo, p, f }) {
  const c = carta(tipo, p, f)
  // Un párrafo vacío es el espacio de la firma.
  return <article className="doc-hoja" aria-label={`${c.titulo} de ${p.nombre}`}>{c.parrafos.map((t, i) => <p key={i} style={{ minHeight: '1.6em', whiteSpace: 'pre-wrap' }}>{t}</p>)}</article>
}

function Liquidacion({ p, f, l }) {
  return (
    <article className="doc-hoja" aria-label={`Liquidación de ${p.nombre}`}>
      <h2 style={{ marginTop: 0 }}>{p.empresa}</h2>
      <p><b>Liquidación · borrador para revisar</b></p>
      <p>{p.nombre} · Cédula {p.cedula} · {p.puesto}</p>
      <p>Ingreso: {fechaLarga(f.ingreso)} · Salida: {fechaLarga(f.salida)} · {CAUSAS[f.motivo]} · {l.anios} años de servicio · Salario mensual {usdExacto(p.salario)}</p>
      <table>
        <tbody>
          {l.conceptos.map(([texto, monto]) => <Fila key={texto} texto={texto} monto={monto} />)}
          <Fila texto="Total antes de descuentos" monto={l.bruto} fuerte />
          <Fila texto="Seguro social" monto={-l.seguroSocial} />
          <Fila texto="Seguro educativo" monto={-l.seguroEducativo} />
          <Fila texto="Neto estimado" monto={l.neto} fuerte />
        </tbody>
      </table>
      <p style={{ marginBottom: 4 }}><b>Antes de pagar, revisar:</b></p>
      <ul style={{ marginTop: 0 }}>{l.pendiente.map((t) => <li key={t}>{t}</li>)}</ul>
    </article>
  )
}

// Comprobantes de pago, cartas y liquidaciones: se arman con la quincena que ya está en Planilla y se imprimen o guardan como PDF.
export default function PersonalPage() {
  const [datos, setDatos] = useState(null)
  const [error, setError] = useState('')
  const [doc, setDoc] = useState('comprobante')
  const [quien, setQuien] = useState('')
  const [f, setF] = useState({ motivo: 'renuncia', dirigida: 'A quien concierne:' })

  const cargar = useCallback((periodo) => getPlanilla(periodo, true)
    .then((r) => { if (r?.error) setError(r.error); else { setError(''); setDatos(r); setQuien('') } })
    .catch(() => setError('No se pudo cargar el personal. Intenta de nuevo.')), [])
  useEffect(() => { cargar() }, [cargar])

  const personas = datos?.personas || []
  // «Todas» solo existe para los comprobantes: una carta o una liquidación es de una persona.
  const elegidas = doc === 'comprobante' && quien === '' ? personas : personas.slice(Number(quien) || 0, (Number(quien) || 0) + 1)
  const campos = { ...f, hoy: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Panama' }) }
  const l = doc === 'liquidacion' && elegidas[0] ? liquidacion({ ...campos, salario: elegidas[0].salario, causa: f.motivo }) : null
  const falta = OBLIGATORIOS[doc].some((k) => !String(f[k] || '').trim()) || (doc === 'liquidacion' && !l)
  const poner = (k) => (e) => setF((v) => ({ ...v, [k]: e.target.value }))

  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page doc-imprimible">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · Personal</div>
            <h1 className="h-title">Comprobantes y cartas</h1>
            <p className="h-sub">Comprobantes de pago de la quincena, cartas de trabajo, preaviso y despido, y el borrador de liquidación. Salen de la quincena cargada en Planilla y se imprimen o se guardan como PDF.</p>
          </div>
        </div>
        {error && <p role="alert" className="alert alert--error">{error}</p>}
        {!datos && !error && <p role="status">Cargando el personal…</p>}
        {datos && !datos.periodo && <p className="card" style={TARJETA}>Todavía no hay ninguna quincena cargada. Sube el Excel de novedades en Planilla y vuelve aquí.</p>}
        {datos?.periodo && personas.length === 0 && <p className="card" style={TARJETA}>Esta quincena no tiene personal en la CSS.</p>}
        {datos?.periodo && personas.length > 0 && (
          <>
            <section className="card doc-no-imprimir" style={{ ...TARJETA, display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))' }} aria-label="Qué documento armar">
              <label className="field"><span className="label">Quincena</span>
                <select className="input" value={clave(datos.periodo)} onChange={(e) => cargar(datos.quincenas.find((q) => clave(q) === e.target.value))}>
                  {datos.quincenas.map((q) => <option key={clave(q)} value={clave(q)}>{nombre(q)}</option>)}
                </select>
              </label>
              <label className="field"><span className="label">Documento</span>
                <select className="input" value={doc} onChange={(e) => setDoc(e.target.value)}>
                  {Object.entries(DOCUMENTOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </label>
              <label className="field"><span className="label">Persona</span>
                <select className="input" value={doc === 'comprobante' ? quien : String(Number(quien) || 0)} onChange={(e) => setQuien(e.target.value)}>
                  {doc === 'comprobante' && <option value="">Todas ({personas.length})</option>}
                  {personas.map((p, i) => <option key={`${p.nombre}-${i}`} value={String(i)}>{p.nombre}</option>)}
                </select>
              </label>
              {CAMPOS[doc].map(([k, etiqueta, tipo]) => (
                <label key={k} className="field" style={tipo === 'area' ? { gridColumn: '1 / -1' } : undefined}><span className="label">{etiqueta}</span>
                  {tipo === 'area' ? <textarea className="input" rows={3} value={f[k] || ''} onChange={poner(k)} />
                    : tipo === 'motivo' ? <select className="input" value={f.motivo} onChange={poner(k)}>{Object.entries(CAUSAS).map(([c, v]) => <option key={c} value={c}>{v}</option>)}</select>
                      : <input className="input" type={tipo} min={tipo === 'number' ? 0 : undefined} step={tipo === 'number' ? '0.01' : undefined} value={f[k] || ''} onChange={poner(k)} />}
                </label>
              ))}
              <div style={{ gridColumn: '1 / -1' }}>
                {['preaviso', 'despido', 'liquidacion'].includes(doc) && <p role="note" className="alert alert--warn">Antes de entregar o pagar, que lo revise el abogado o el contador: un despido o una liquidación mal hechos terminan en reclamo.</p>}
                {doc === 'comprobante' && <p className="h-sub">Los montos son los del borrador de Planilla. Compáralos con lo que de verdad se pagó antes de entregarlos.</p>}
                <button type="button" className="btn btn--primary" disabled={falta} onClick={() => window.print()}>Imprimir o guardar como PDF</button>
                {falta && <span className="h-sub" style={{ marginLeft: 12 }}>Completa los datos de arriba para imprimir.</span>}
              </div>
            </section>
            {elegidas.map((p, i) => (
              doc === 'comprobante' ? <Comprobante key={`${p.nombre}-${i}`} p={p} periodo={datos.periodo} />
                : doc === 'liquidacion' ? (l ? <Liquidacion key={p.nombre} p={p} f={f} l={l} /> : <p key={p.nombre} className="card" style={TARJETA}>Escribe la fecha de ingreso y el último día de trabajo para ver el cálculo.</p>)
                  : <Carta key={p.nombre} tipo={doc} p={p} f={campos} />
            ))}
          </>
        )}
      </main>
    </div>
  )
}
