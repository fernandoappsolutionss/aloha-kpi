'use client'
import { useCallback, useEffect, useState } from 'react'
import Sidebar from '../../../components/Sidebar'
import ContabilidadNavigation from '../../../components/ContabilidadNavigation'
import TableScroller from '../../../components/TableScroller'
import { getContabilidadDiaria, aprobarRegistro, indicarGasto, cargarFacturaPago } from '../../actions/contabilidad'
import { usdExacto, fechaCorta } from '../../../components/caja/formato'
import { ImportarExtracto } from '../../../components/caja/ImportarExtracto'

const EMPRESAS = [{ id: 'altavia', nombre: 'Altavia' }, { id: 'ff', nombre: 'F&F' }]
const AVISO = { marginTop: 12, background: 'var(--warn-bg)', border: '1px solid var(--warn-line)', color: 'var(--warn-text)' }

const CORTE = { error: 'Se cortó la conexión. Revisa en Zoho si quedó hecho antes de reintentar.' }
const CAMPO = { display: 'grid', gap: 4 }

// Un renglón del banco por resolver. Tres caminos: aprobar lo que KPI propone, decirle qué gasto es (y KPI lo
// recuerda para los próximos iguales) o cargar la factura que ese pago canceló. Cada uno escribe en Zoho ese
// renglón y nada más. `estado` vive en la cola, que también lo mueve al aprobar varios de una vez:
// '' | 'enviando' | 'hecho' | texto del error.
function Renglon({ cuentaId, l, cuentasGasto, proveedores, estado, setEstado, enLote }) {
  const esSalida = l.monto < 0
  const [indicando, setIndicando] = useState(!l.firma && esSalida)
  const [gasto, setGasto] = useState('')
  const [recordar, setRecordar] = useState(true)
  const [conFactura, setConFactura] = useState(false)
  const [proveedor, setProveedor] = useState('') // id en Zoho, o 'nuevo'
  const [nuevo, setNuevo] = useState('')
  const [numero, setNumero] = useState('')
  const [archivo, setArchivo] = useState(null)
  const [aviso, setAviso] = useState('')
  const enviar = async (accion) => {
    setEstado('enviando')
    const r = await accion().catch(() => CORTE)
    setAviso(r?.aviso || '')
    setEstado(r?.ok ? 'hecho' : r?.error || 'No se pudo registrar.')
  }
  const cargarFactura = () => {
    const fd = new FormData()
    const campos = { cuentaId, lineaId: l.id, cuentaGastoId: gasto, numero, ...(proveedor === 'nuevo' ? { proveedorNuevo: nuevo } : { proveedorId: proveedor }) }
    for (const [k, v] of Object.entries(campos)) fd.set(k, v)
    if (archivo) fd.set('archivo', archivo)
    return cargarFacturaPago(fd)
  }
  const facturaLista = numero.trim() && (proveedor === 'nuevo' ? nuevo.trim().length >= 2 : proveedor)
  const enviando = estado === 'enviando' || enLote
  return (
    <tr>
      <td style={{ whiteSpace: 'nowrap' }}>{fechaCorta(l.fecha)}</td>
      <td style={{ overflowWrap: 'anywhere', maxWidth: 280 }}>{l.detalle}</td>
      <td style={{ whiteSpace: 'nowrap' }}>{usdExacto(l.monto)}</td>
      <td style={{ minWidth: 220 }}>{l.propuesta || 'KPI todavía no sabe qué es'}</td>
      <td style={{ minWidth: 240 }}>
        {estado === 'hecho' && <span role="status">✅ Registrado en Zoho{aviso && `. ${aviso}`}</span>}
        {estado !== 'hecho' && !indicando && l.firma && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn--primary" disabled={enviando} onClick={() => enviar(() => aprobarRegistro(cuentaId, l.id, l.firma))}>
              {estado === 'enviando' ? 'Registrando…' : 'Aprobar'}
            </button>
            {esSalida && cuentasGasto.length > 0 && <button type="button" className="btn" disabled={enviando} onClick={() => setIndicando(true)}>Es otra cosa</button>}
          </div>
        )}
        {estado !== 'hecho' && indicando && (cuentasGasto.length === 0
          ? <span>No se pudo leer el catálogo de cuentas de Zoho. Vuelve a cargar la pantalla.</span>
          : (
            <div style={{ display: 'grid', gap: 8 }}>
              <label style={CAMPO}>
                <span className="label">¿Qué gasto es?</span>
                <select className="select" value={gasto} disabled={enviando} onChange={(ev) => setGasto(ev.target.value)}>
                  <option value="">Elige la cuenta…</option>
                  {cuentasGasto.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </label>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input type="checkbox" checked={conFactura} disabled={enviando} onChange={(ev) => setConFactura(ev.target.checked)} />
                <span>Tengo la factura de este pago</span>
              </label>
              {conFactura ? <>
                <label style={CAMPO}>
                  <span className="label">Proveedor</span>
                  <select className="select" value={proveedor} disabled={enviando} onChange={(ev) => setProveedor(ev.target.value)}>
                    <option value="">Elige el proveedor…</option>
                    {proveedores.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    <option value="nuevo">Es un proveedor nuevo…</option>
                  </select>
                </label>
                {proveedor === 'nuevo' && (
                  <label style={CAMPO}>
                    <span className="label">Nombre del proveedor, como sale en la factura</span>
                    <input className="input" value={nuevo} maxLength={120} disabled={enviando} onChange={(ev) => setNuevo(ev.target.value)} />
                  </label>
                )}
                <label style={CAMPO}>
                  <span className="label">Número de la factura</span>
                  <input className="input" value={numero} maxLength={50} disabled={enviando} onChange={(ev) => setNumero(ev.target.value)} />
                </label>
                <label style={CAMPO}>
                  <span className="label">Comprobante: PDF o foto, hasta 4 MB (opcional)</span>
                  <input type="file" accept=".pdf,.jpg,.jpeg,.png" disabled={enviando} style={{ fontSize: 16, maxWidth: '100%' }} onChange={(ev) => setArchivo(ev.target.files?.[0] || null)} />
                </label>
                <span className="h-sub">KPI carga la factura en Zoho por {usdExacto(Math.abs(l.monto))} con fecha {fechaCorta(l.fecha)} y registra este renglón como su pago.</span>
              </> : (
                <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <input type="checkbox" checked={recordar} disabled={enviando} onChange={(ev) => setRecordar(ev.target.checked)} />
                  <span>Recordarlo para los próximos iguales</span>
                </label>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn btn--primary" disabled={enviando || !gasto || (conFactura && !facturaLista)}
                  onClick={() => enviar(conFactura ? cargarFactura : () => indicarGasto(cuentaId, l.id, gasto, recordar))}>
                  {estado === 'enviando' ? 'Registrando…' : conFactura ? 'Cargar la factura y registrar el pago' : 'Registrar en Zoho'}
                </button>
                {l.firma && <button type="button" className="btn" disabled={enviando} onClick={() => setIndicando(false)}>Volver a la propuesta</button>}
              </div>
            </div>
          ))}
        {estado !== 'hecho' && !l.firma && !esSalida && <span>Falta el cobro en Zoho: lo registra el centro</span>}
        {estado && !['hecho', 'enviando'].includes(estado) && <p role="alert" className="alert alert--error" style={{ marginTop: 8 }}>{estado}</p>}
      </td>
    </tr>
  )
}

// Lo que Zoho tiene del banco sin registrar: primero lo que solo espera un clic, después lo que
// espera una indicación y al final lo que depende de otra persona.
function Cola({ cuenta, cuentasGasto, proveedores }) {
  const [estados, setEstados] = useState({}) // por renglón; ver Renglon
  const [lote, setLote] = useState('') // '' | 'confirmar' | 'enviando'
  if (!cuenta.cola?.length) return <p role="status" style={{ marginTop: 12 }}>✅ No hay nada por registrar en esta cuenta.</p>
  const orden = (l) => (l.firma ? 0 : l.monto < 0 ? 1 : 2)
  const lista = [...cuenta.cola].sort((a, b) => orden(a) - orden(b) || b.fecha.localeCompare(a.fecha))
  const cuantos = (n) => lista.filter((l) => orden(l) === n).length
  const titulo = `cola-${cuenta.id}`
  const poner = (id, v) => setEstados((e) => ({ ...e, [id]: v }))
  // De una vez solo va lo que KPI propone por registros anteriores o por indicación; una sugerencia de la IA se mira una por una.
  const listos = lista.filter((l) => l.firma && !l.ia && estados[l.id] !== 'hecho')
  const sugeridas = lista.filter((l) => l.ia && estados[l.id] !== 'hecho').length
  // shortcut: uno por uno con la misma acción de «Aprobar», que vuelve a leer Zoho cada vez (unos segundos por
  // renglón). Si la cola diaria pasa de unas decenas, hacer una acción que lea Zoho una sola vez para todos.
  const aprobarListos = async () => {
    setLote('enviando')
    for (const l of listos) {
      poner(l.id, 'enviando')
      const r = await aprobarRegistro(cuenta.id, l.id, l.firma).catch(() => CORTE)
      poner(l.id, r?.ok ? 'hecho' : r?.error || 'No se pudo registrar.')
    }
    setLote('')
  }
  return (
    <>
      <h3 id={titulo} style={{ fontSize: 14, margin: '16px 0 0' }}>Por resolver</h3>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>
        {cuantos(0)} listos para aprobar · {cuantos(1)} esperan que digas qué gasto son · {cuantos(2)} entradas esperan que el centro registre el cobro.
      </p>
      {lote === '' && listos.length > 1 && <button type="button" className="btn btn--primary" style={{ marginTop: 12 }} onClick={() => setLote('confirmar')}>Aprobar los {listos.length} listos de una vez</button>}
      {lote === 'confirmar' && (
        <div role="group" aria-label="Confirmar la aprobación de varios renglones" className="alert" style={AVISO}>
          <p style={{ margin: 0 }}>Se van a registrar en Zoho {listos.length} renglones tal como KPI los propone abajo.{sugeridas > 0 && ` Las ${sugeridas} sugerencias de la IA no entran: apruébalas una por una.`}</p>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
            <button type="button" className="btn btn--primary" onClick={aprobarListos}>Sí, aprobar los {listos.length}</button>
            <button type="button" className="btn" onClick={() => setLote('')}>Cancelar</button>
          </div>
        </div>
      )}
      {lote === 'enviando' && <p role="status" className="alert" style={AVISO}>Registrando en Zoho, uno por uno… No cierres esta pantalla hasta que termine.</p>}
      <TableScroller label={`Por resolver, ${cuenta.nombre}`}>
        <table className="table" style={{ marginTop: 12 }} aria-labelledby={titulo}>
          <thead><tr><th>Fecha</th><th>Detalle del banco</th><th>Monto</th><th>Qué propone KPI</th><th>Tu decisión</th></tr></thead>
          <tbody>{lista.map((l) => <Renglon key={l.id} cuentaId={cuenta.id} l={l} cuentasGasto={cuentasGasto} proveedores={proveedores}
            estado={estados[l.id] || ''} setEstado={(v) => poner(l.id, v)} enLote={lote === 'enviando'} />)}</tbody>
        </table>
      </TableScroller>
    </>
  )
}

// Conciliación del día de una cuenta: saldo del banco contra saldo en Zoho a la misma fecha.
function Conciliacion({ k, desde }) {
  if (!k) return null
  if (k.diferencia === null) {
    return <p role="status" className="alert" style={AVISO}>⚠️ Sin conciliar: {k.saldoBanco === null ? 'falta el saldo del banco. Sube un extracto de esta cuenta.' : 'Zoho no entregó el saldo en libros.'}</p>
  }
  const dato = (titulo, monto) => <div><div className="label">{titulo}</div><b>{usdExacto(monto)}</b></div>
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}>
        {dato(`Banco al ${fechaCorta(k.fecha)}`, k.saldoBanco)}
        {dato('Zoho ese día', k.saldoLibros)}
        {dato('Diferencia', k.diferencia)}
      </div>
      <p role="status" className="h-sub" style={{ margin: '8px 0 0' }}>
        {k.diferencia === 0 ? '✅ Conciliada: el banco y Zoho tienen el mismo saldo.'
          : k.porExplicar === 0 ? 'La diferencia son los movimientos de abajo: al resolverlos, la cuenta cuadra.'
            : `De la diferencia, ${usdExacto(k.delMes)} son los movimientos de abajo y ${usdExacto(k.porExplicar)} no se explican con ellos: vienen de antes del ${fechaCorta(desde)} o de un extracto incompleto.`}
      </p>
    </div>
  )
}

// Bancos y tarjetas que Zoho lleva y que KPI no puede conciliar porque no recibe su extracto.
function BancosFuera({ lista }) {
  if (!lista?.length) return null
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-labelledby="bancos-fuera">
      <h2 id="bancos-fuera" style={{ fontSize: 16, margin: 0 }}>Bancos sin conciliar</h2>
      <p className="h-sub" style={{ margin: '6px 0 0' }}>Zoho lleva estas cuentas, pero KPI no recibe su extracto. Para conciliarlas cada día hay que subirlo también.</p>
      <ul style={{ margin: '8px 0 0', paddingLeft: 20 }}>
        {lista.map((b) => <li key={b.id}>{b.nombre} · saldo en Zoho {usdExacto(b.saldo)}</li>)}
      </ul>
    </section>
  )
}

function Cuenta({ c, cuentasGasto, proveedores, desde }) {
  return (
    <section className="card" style={{ padding: 20, marginBottom: 16 }} aria-label={c.nombre}>
      <h2 style={{ fontSize: 16, margin: 0 }}>{c.nombre}</h2>
      {c.error && <p role="alert" className="alert alert--error" style={{ marginTop: 12 }}>{c.error}</p>}
      {!c.error && <>
        <p className="h-sub" style={{ margin: '6px 0 0' }}>
          {c.hasta ? `Extracto en KPI hasta el ${fechaCorta(c.hasta)}` : 'Sin extracto en KPI'}{c.zohoHasta && ` · en Zoho hasta el ${fechaCorta(c.zohoHasta)}`} · {c.calzados} movimientos ya cuadran
        </p>
        <Conciliacion k={c.conciliacion} desde={desde} />
        {(c.atraso === null || c.atraso > 2) && (
          <p role="alert" className="alert" style={AVISO}>
            ⚠️ {c.atraso === null ? 'Esta cuenta no tiene extracto.' : `El extracto tiene ${c.atraso} días de atraso.`} Sube el más reciente arriba, en «Subir extracto», para revisar hasta ayer.
          </p>
        )}
        {c.esperanZoho > 0 && (
          <p role="status" className="alert" style={AVISO}>
            📥 {c.esperanZoho} movimientos del banco posteriores al {fechaCorta(c.zohoHasta)} todavía no están en Zoho. KPI los envía solo la próxima vez que subas un extracto de esta cuenta, y entonces aparecerán aquí para resolver.
          </p>
        )}
        <Cola cuenta={c} cuentasGasto={cuentasGasto} proveedores={proveedores} />
        {c.pendientes.length > 0 && (
          <details style={{ marginTop: 16 }}>
            <summary style={{ cursor: 'pointer', minHeight: 44, paddingBlock: 10, fontWeight: 600 }}>Ver {c.pendientes.length} diferencias entre el extracto y Zoho</summary>
            <p className="h-sub" style={{ margin: '6px 0 0' }}>Movimientos que están en un lado y no en el otro. Sirve para revisar; aquí no se registra nada.</p>
            <TableScroller label={`Diferencias de ${c.nombre}`}>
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
          </details>
        )}
      </>}
    </section>
  )
}

// Facturas de proveedor que Zoho tiene abiertas: lo que falta pagar o falta registrar como pagado.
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

  const cargar = useCallback(() => {
    getContabilidadDiaria()
      .then((r) => { if (r?.error) setError(r.error); else { setError(''); setDatos(r) } })
      .catch(() => setError('No se pudo cargar la revisión. Intenta de nuevo.'))
  }, [])
  useEffect(() => { cargar() }, [cargar])

  const cuentas = datos ? datos.cuentas.filter((c) => c.empresa === empresa) : []
  const porRegistrar = (id) => datos.cuentas.filter((c) => c.empresa === id).reduce((n, c) => n + (c.cola?.length || 0), 0)

  return (
    <div className="shell">
      <Sidebar rol="admin_general" />
      <main id="main-content" data-page-state={!datos && !error ? 'loading' : error ? 'error' : 'ready'} className="main operations-page">
        <ContabilidadNavigation />
        <div className="main__head">
          <div>
            <div className="label" style={{ marginBottom: 10 }}>Contabilidad · Altavia y F&amp;F</div>
            <h1 className="h-title">Contabilidad diaria</h1>
            <p className="h-sub">Cada movimiento del banco, listo para aprobar o para que digas qué es. Más abajo: efectivo, facturas por pagar y vencimientos legales.</p>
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
          <ol className="h-sub" style={{ marginTop: 0, paddingLeft: 20 }}>
            <li>Sube el extracto del día aquí abajo, una sola vez: KPI lo pasa a la Curva 13 y a Zoho.</li>
            <li>Aprueba lo que KPI ya propone.</li>
            <li>Donde KPI no sabe, dile qué gasto es: lo recordará para la próxima vez. Si tienes la factura de ese pago, cárgala ahí mismo.</li>
          </ol>
          <ImportarExtracto onCambio={cargar} />
          <p className="h-sub">Revisión desde el {fechaCorta(datos.desde)}. En Zoho solo se registra lo que decidas aquí.</p>
          {cuentas.map((c) => <Cuenta key={c.id} c={c} cuentasGasto={datos.cuentasGasto[empresa] || []} proveedores={datos.proveedores?.[empresa] || []} desde={datos.desde} />)}
          <BancosFuera lista={datos.bancosFuera?.[empresa]} />
          <Efectivo e={datos.efectivo[empresa]} />
          <Facturas f={datos.facturas[empresa]} />
          <Aprobados lista={datos.aprobados.filter((a) => a.empresa === empresa)} />
          <Obligaciones o={datos.obligaciones} />
        </>}
      </main>
    </div>
  )
}
