'use server'
import { requireCurrentCaja } from '../../lib/auth'
import { puedeDirigirCaja } from '../../lib/caja/direccion.mjs'
import { listarCuentas } from '../../lib/caja/repo'
import { hoyPanama, sumarDias } from '../../lib/caja/semanas.mjs'
import { zohoRefreshToken } from '../../lib/zoho-conexion'
import { DIAS, MARGEN, ORGS_EMPRESA, cuentaZoho, movimientosZoho, sinRegistrar, facturasPorPagar, cuentasDeGasto, proveedoresZoho, faltaPermiso } from '../../lib/contabilidad/zoho.mjs'
import { proponer, registrar, firma, patron, datosFactura, facturaDePago, adjuntarComprobante } from '../../lib/contabilidad/registro.mjs'
import { revisionDiaria, textoPropuesta } from '../../lib/contabilidad/revision'
import { guardarAprobacion } from '../../lib/contabilidad/historial'
import { cierreMensual, asentarDepreciacion as asentar, cerrarMes as cerrar } from '../../lib/contabilidad/cierre'
import { MES } from '../../lib/contabilidad/cierre.mjs'
import { paqueteAnual, ingresosAnuales } from '../../lib/contabilidad/anual'
import { ANIO } from '../../lib/contabilidad/anual.mjs'
import { reglasGasto, guardarRegla } from '../../lib/contabilidad/reglas'
import { leerNovedades } from '../../lib/contabilidad/novedades.mjs'
import { vistaPlanilla } from '../../lib/contabilidad/planilla.mjs'
import { guardarNovedades, quincenas, novedadesDe } from '../../lib/contabilidad/planilla'
import { personas } from '../../lib/contabilidad/personal.mjs'
import { resumenMensual } from '../../lib/contabilidad/mensual.mjs'

// Actividades diarias 1, 2 y 3 de contabilidad: la revisión completa vive en lib/contabilidad/revision.js.
// La leen y la accionan el Master y la administradora (puedeDirigirCaja); nadie más de la lista de caja.
export async function getContabilidadDiaria() {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  return revisionDiaria()
}

// Cierre de un mes ('2026-11'): conciliación bancaria, informes financieros y depreciación. Solo lectura.
export async function getCierreMensual(mes) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  return cierreMensual(mes)
}

// La administradora tiene la factura de un pago que el banco ya hizo: KPI la carga en Zoho (con el proveedor,
// si es nuevo), registra ese renglón como su pago y le adjunta el comprobante. Recibe un FormData.
export async function cargarFacturaPago(form) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  const d = datosFactura(form)
  if (d.error) return d
  let cargada = false
  try {
    const cuenta = (await listarCuentas()).find((c) => c.id === d.cuentaId)
    const zoho = cuenta && cuentaZoho(cuenta)
    if (!zoho) return { error: 'Cuenta sin conexión a Zoho' }
    const refresh = await zohoRefreshToken()
    // Todo se lee de Zoho ahora: del navegador solo se aceptan identificadores, el número y el nombre nuevo.
    const [cola, cuentas, proveedores, facturas] = await Promise.all([sinRegistrar(zoho, refresh), cuentasDeGasto(zoho.orgId, refresh), proveedoresZoho(zoho.orgId, refresh), facturasPorPagar(zoho.orgId, refresh)])
    const linea = proponer(cola).find((l) => l.id === d.lineaId)
    const gasto = cuentas.find((c) => c.id === d.cuentaGastoId)
    if (!linea || !gasto) return { error: 'Este renglón o esa cuenta ya no están así en Zoho. Vuelve a cargar la pantalla.' }
    if (linea.monto >= 0) return { error: 'Solo una salida de dinero puede ser el pago de una factura.' }
    const propuesta = await facturaDePago(zoho, linea, d, { proveedores, facturas }, refresh)
    cargada = true
    await registrar(zoho, { ...linea, propuesta }, refresh)
    // Zoho ya quedó escrito: si falla el historial o el comprobante, no se le dice a la persona que reintente.
    await guardarAprobacion({ usuarioId: u.id, cuentaId: d.cuentaId, linea, registro: `Factura ${d.numero} de ${propuesta.proveedor} cargada en «${gasto.nombre}» y pagada con este renglón` })
      .catch((e) => console.error('[contabilidad] factura sin historial', JSON.stringify({ usuario: u.id, cuenta: d.cuentaId, renglon: d.lineaId }), e?.message))
    const sinAdjunto = d.archivo && await adjuntarComprobante(zoho.orgId, propuesta.facturas[0].id, d.archivo, refresh).then(() => false, (e) => { console.error('[contabilidad] factura sin comprobante', e?.message, e?.detalle || ''); return true })
    return { ok: true, ...(sinAdjunto && { aviso: 'La factura y el pago quedaron registrados, pero el comprobante no se pudo adjuntar. Adjúntalo en Zoho.' }) }
  } catch (e) {
    console.error('[contabilidad] factura sin cargar', e?.message, e?.detalle || '')
    if (faltaPermiso(e)) return { error: 'Zoho todavía no dio permiso para cargar facturas. Fernando Pérez debe entrar a Conexión Zoho y volver a conectar.' }
    const motivo = e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'no se pudo completar'
    // Con la factura ya en Zoho, reintentar es seguro: se reutiliza en vez de duplicarse.
    return { error: cargada ? `La factura quedó cargada en Zoho, pero el pago no se registró (${motivo}). Vuelve a intentarlo: no se duplicará.`
      : e?.detalle ? motivo : 'No se pudo cargar la factura en Zoho. Vuelve a intentarlo: no se duplicará.' }
  }
}

// Registra en Zoho UN asiento de depreciación que falta en el mes, copiado del mes anterior.
export async function asentarDepreciacion(empresa, mes, asientoId) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!Object.hasOwn(ORGS_EMPRESA, String(empresa)) || !MES.test(String(mes)) || !/^\d{1,30}$/.test(String(asientoId))) return { error: 'Solicitud inválida' }
  return asentar(empresa, mes, String(asientoId))
}

// Deja cerrado el mes de una empresa en KPI, con la foto de sus informes.
export async function cerrarMes(empresa, mes) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!Object.hasOwn(ORGS_EMPRESA, String(empresa)) || !MES.test(String(mes))) return { error: 'Solicitud inválida' }
  try { return await cerrar(empresa, mes, u.id) } catch (e) {
    console.error('[contabilidad] cierre sin guardar', e?.message)
    return { error: 'No se pudo cerrar el mes. Intenta de nuevo.' }
  }
}

// Paquete anual ('2026'): estado de resultados y balance del año, y lo que quedó de cada cierre mensual. Solo lectura.
export async function getPaqueteAnual(anio) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!ANIO.test(String(anio))) return { error: 'Solicitud inválida' }
  return paqueteAnual(String(anio))
}

// Lo facturado en el año por centro, para la declaración municipal. Lee todas las facturas del año: tarda. Solo lectura.
export async function getIngresosPorCentro(empresa, anio) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!Object.hasOwn(ORGS_EMPRESA, String(empresa)) || !ANIO.test(String(anio))) return { error: 'Solicitud inválida' }
  return ingresosAnuales(String(empresa), String(anio))
}

// Planilla de una quincena ({ anio, mes, quincena }; sin periodo, la última subida): el borrador por empresa que paga.
// `conCedula` añade la lista de personas con su cédula: solo la pide la pantalla que imprime comprobantes y cartas.
export async function getPlanilla(periodo, conCedula = false) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  try {
    const lista = await quincenas()
    const p = periodo || lista[0]
    const datos = p ? await novedadesDe(Number(p.anio), Number(p.mes), Number(p.quincena)) : null
    return { quincenas: lista, periodo: datos ? { anio: Number(p.anio), mes: Number(p.mes), quincena: Number(p.quincena) } : null, grupos: datos ? vistaPlanilla(datos) : [], personas: conCedula === true ? personas(datos) : undefined }
  } catch (e) {
    console.error('[contabilidad] planilla', e?.message)
    return { error: 'No se pudo cargar la planilla. Intenta de nuevo.' }
  }
}

// SIPE e Informe 03 de un mes ('2026-12'; sin mes, el último con quincenas subidas): lo ganado y la renta retenida
// por persona, con su cédula, que es como se la busca en los dos portales.
export async function getPlanillaMensual(mes) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (mes !== undefined && !/^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes))) return { error: 'Solicitud inválida' }
  try {
    const lista = await quincenas()
    const meses = [...new Set(lista.map((q) => `${q.anio}-${String(q.mes).padStart(2, '0')}`))]
    const elegido = mes || meses[0]
    if (!elegido) return { meses, mes: null }
    const [anio, m] = elegido.split('-').map(Number)
    const subidas = lista.filter((q) => Number(q.anio) === anio && Number(q.mes) === m)
    const datos = await Promise.all(subidas.map(async (q) => ({ quincena: Number(q.quincena), datos: await novedadesDe(anio, m, Number(q.quincena)) })))
    return { meses, mes: elegido, ...resumenMensual(m, datos) }
  } catch (e) {
    console.error('[contabilidad] planilla mensual', e?.message)
    return { error: 'No se pudo cargar el mes. Intenta de nuevo.' }
  }
}

// Recibe el Excel de novedades de la quincena y lo guarda. Subir la misma quincena otra vez la reemplaza.
export async function subirNovedades(formData) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  const archivo = formData?.get?.('archivo')
  if (!archivo || typeof archivo.arrayBuffer !== 'function' || !/\.xlsx$/i.test(archivo.name || '')) return { error: 'Sube el Excel de novedades (.xlsx).' }
  if (archivo.size > 2 * 1024 * 1024) return { error: 'El archivo pesa demasiado para ser el Excel de novedades.' }
  try {
    const datos = await leerNovedades(Buffer.from(await archivo.arrayBuffer()))
    await guardarNovedades(datos, String(archivo.name).slice(0, 200), u.id)
    return { ok: true, periodo: { anio: datos.anio, mes: datos.mes, quincena: datos.quincena }, colaboradores: datos.colaboradores.length, servicios: datos.servicios.length, fuera: datos.fuera }
  } catch (e) {
    if (e?.legible) return { error: e.message }
    console.error('[contabilidad] novedades sin guardar', e?.message)
    return { error: 'No se pudo guardar el Excel de novedades. Intenta de nuevo.' }
  }
}

// Escribe en Zoho UN renglón de la cola, y solo si la propuesta sigue siendo la que la persona
// vio: se vuelve a calcular con los datos de Zoho de este momento y se compara su firma.
export async function aprobarRegistro(cuentaId, lineaId, firmaVista) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!Number.isInteger(cuentaId) || !/^\d{1,30}$/.test(String(lineaId)) || typeof firmaVista !== 'string' || !firmaVista) return { error: 'Solicitud inválida' }
  try {
    const cuenta = (await listarCuentas()).find((c) => c.id === cuentaId)
    const zoho = cuenta && cuentaZoho(cuenta)
    if (!zoho) return { error: 'Cuenta sin conexión a Zoho' }
    const hoy = hoyPanama()
    const refresh = await zohoRefreshToken()
    // Las facturas se vuelven a leer ahora: si alguna ya se pagó, la propuesta deja de ser la que se vio.
    const [libros, cola, facturas, reglas] = await Promise.all([movimientosZoho(zoho, sumarDias(hoy, -DIAS - MARGEN), hoy, refresh), sinRegistrar(zoho, refresh),
      facturasPorPagar(zoho.orgId, refresh).catch(() => []), reglasGasto().catch(() => [])])
    const linea = proponer([...libros, ...cola], facturas, reglas.filter((r) => r.empresa === cuenta.empresa)).find((l) => l.id === String(lineaId))
    if (!linea?.propuesta || firma(linea.propuesta) !== firmaVista) return { error: 'Este renglón cambió en Zoho desde que cargaste la pantalla. Vuelve a cargarla.' }
    await registrar(zoho, linea, refresh)
    // Zoho ya quedó escrito: si el historial falla, no se le dice a la persona que reintente.
    await guardarAprobacion({ usuarioId: u.id, cuentaId, linea, registro: textoPropuesta(linea.propuesta) })
      .catch((e) => console.error('[contabilidad] aprobado sin historial', JSON.stringify({ usuario: u.id, cuenta: cuentaId, renglon: String(lineaId) }), e?.message))
    // Una sugerencia de la IA que la persona aprueba pasa a ser regla suya: la próxima ya no sale como sugerencia.
    if (linea.propuesta.origen === 'ia') await guardarRegla({ empresa: cuenta.empresa, patron: patron(linea.detalle), cuentaId: linea.propuesta.cuentaId, cuenta: linea.propuesta.cuenta, usuarioId: u.id })
      .catch((e) => console.error('[contabilidad] sugerencia aprobada sin regla', e?.message))
    return { ok: true }
  } catch (e) {
    if (faltaPermiso(e)) return { error: 'Zoho no dio permiso para registrar. Entra a Conexión Zoho y vuelve a conectar.' }
    return { error: e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar en Zoho. Revisa en Zoho si quedó hecho antes de reintentar.' }
  }
}

// La administradora indica qué gasto es un renglón que KPI no supo proponer (o corrige la propuesta).
// Se registra en Zoho en esa cuenta contable y, si lo pide, KPI lo recuerda para los renglones iguales.
export async function indicarGasto(cuentaId, lineaId, cuentaGastoId, recordar) {
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  if (!Number.isInteger(cuentaId) || !/^\d{1,30}$/.test(String(lineaId)) || !/^\d{1,30}$/.test(String(cuentaGastoId)) || typeof recordar !== 'boolean') return { error: 'Solicitud inválida' }
  try {
    const cuenta = (await listarCuentas()).find((c) => c.id === cuentaId)
    const zoho = cuenta && cuentaZoho(cuenta)
    if (!zoho) return { error: 'Cuenta sin conexión a Zoho' }
    const refresh = await zohoRefreshToken()
    // El renglón y la cuenta contable se leen de Zoho ahora: lo que manda el navegador no se usa tal cual.
    const [cola, cuentas] = await Promise.all([sinRegistrar(zoho, refresh), cuentasDeGasto(zoho.orgId, refresh)])
    const linea = proponer(cola).find((l) => l.id === String(lineaId))
    const gasto = cuentas.find((c) => c.id === String(cuentaGastoId))
    if (!linea || !gasto) return { error: 'Este renglón o esa cuenta ya no están así en Zoho. Vuelve a cargar la pantalla.' }
    if (linea.monto >= 0) return { error: 'Solo una salida de dinero se puede registrar como gasto.' }
    await registrar(zoho, { ...linea, propuesta: { accion: 'gasto_cuenta', cuentaId: gasto.id, cuenta: gasto.nombre } }, refresh)
    // Zoho ya quedó escrito: si falla el historial o la regla, no se le dice a la persona que reintente.
    const fallo = (que) => (e) => console.error(`[contabilidad] indicado sin ${que}`, JSON.stringify({ usuario: u.id, cuenta: cuentaId, renglon: String(lineaId) }), e?.message)
    await guardarAprobacion({ usuarioId: u.id, cuentaId, linea, registro: `Registrado como gasto en «${gasto.nombre}», por indicación` }).catch(fallo('historial'))
    const texto = patron(linea.detalle)
    if (recordar && texto) await guardarRegla({ empresa: cuenta.empresa, patron: texto, cuentaId: gasto.id, cuenta: gasto.nombre, usuarioId: u.id }).catch(fallo('regla'))
    return { ok: true }
  } catch (e) {
    if (faltaPermiso(e)) return { error: 'Zoho no dio permiso para registrar. Entra a Conexión Zoho y vuelve a conectar.' }
    return { error: e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar en Zoho. Revisa en Zoho si quedó hecho antes de reintentar.' }
  }
}
