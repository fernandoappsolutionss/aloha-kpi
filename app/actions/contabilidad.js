'use server'
import { requireCurrentMaster, requireCurrentCaja } from '../../lib/auth'
import { isMaster } from '../../lib/current-user.mjs'
import { puedeDirigirCaja } from '../../lib/caja/direccion.mjs'
import { listarCuentas } from '../../lib/caja/repo'
import { hoyPanama, sumarDias } from '../../lib/caja/semanas.mjs'
import { zohoRefreshToken } from '../../lib/zoho-conexion'
import { DIAS, MARGEN, cuentaZoho, movimientosZoho, sinRegistrar, faltaPermiso } from '../../lib/contabilidad/zoho.mjs'
import { proponer, registrar, firma } from '../../lib/contabilidad/registro.mjs'
import { revisionDiaria } from '../../lib/contabilidad/revision'

// Actividades diarias 1, 2 y 3 de contabilidad: la revisión completa vive en lib/contabilidad/revision.js.
// La leen el Master y la administradora; aprobar (abajo) sigue siendo solo del Master.
export async function getContabilidadDiaria() {
  let u
  try { u = await requireCurrentCaja() } catch { return { error: 'No autorizado' } }
  if (!puedeDirigirCaja(u)) return { error: 'No autorizado' }
  return { ...await revisionDiaria(), puedeAprobar: isMaster(u) }
}

// Escribe en Zoho UN renglón de la cola, y solo si la propuesta sigue siendo la que la persona
// vio: se vuelve a calcular con los datos de Zoho de este momento y se compara su firma.
export async function aprobarRegistro(cuentaId, lineaId, firmaVista) {
  try { await requireCurrentMaster() } catch { return { error: 'No autorizado' } }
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
    return { ok: true }
  } catch (e) {
    if (faltaPermiso(e)) return { error: 'Zoho no dio permiso para registrar. Entra a Conexión Zoho y vuelve a conectar.' }
    return { error: e?.detalle ? `Zoho no lo aceptó: ${e.detalle}` : 'No se pudo registrar en Zoho. Revisa en Zoho si quedó hecho antes de reintentar.' }
  }
}
