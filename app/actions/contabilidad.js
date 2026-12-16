'use server'
import { requireCurrentCaja } from '../../lib/auth'
import { puedeDirigirCaja } from '../../lib/caja/direccion.mjs'
import { listarCuentas } from '../../lib/caja/repo'
import { hoyPanama, sumarDias } from '../../lib/caja/semanas.mjs'
import { zohoRefreshToken } from '../../lib/zoho-conexion'
import { DIAS, MARGEN, cuentaZoho, movimientosZoho, sinRegistrar, faltaPermiso } from '../../lib/contabilidad/zoho.mjs'
import { proponer, registrar, firma } from '../../lib/contabilidad/registro.mjs'
import { revisionDiaria, textoPropuesta } from '../../lib/contabilidad/revision'
import { guardarAprobacion } from '../../lib/contabilidad/historial'
import { cierreMensual } from '../../lib/contabilidad/cierre'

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
    const [libros, cola] = await Promise.all([movimientosZoho(zoho, sumarDias(hoy, -DIAS - MARGEN), hoy, refresh), sinRegistrar(zoho, refresh)])
    const linea = proponer([...libros, ...cola]).find((l) => l.id === String(lineaId))
    if (!linea?.propuesta || firma(linea.propuesta) !== firmaVista) return { error: 'Este renglón cambió en Zoho desde que cargaste la pantalla. Vuelve a cargarla.' }
    await registrar(zoho, linea, refresh)
    // Zoho ya quedó escrito: si el historial falla, no se le dice a la persona que reintente.
    await guardarAprobacion({ usuarioId: u.id, cuentaId, linea, registro: textoPropuesta(linea.propuesta) })
      .catch((e) => console.error('[contabilidad] aprobado sin historial', JSON.stringify({ usuario: u.id, cuenta: cuentaId, renglon: String(lineaId) }), e?.message))
    return { ok: true }
  } catch (e) {
    if (faltaPermiso(e)) return { error: 'Zoho no dio permiso para registrar. Entra a Conexión Zoho y vuelve a conectar.' }
    return { error: e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar en Zoho. Revisa en Zoho si quedó hecho antes de reintentar.' }
  }
}
