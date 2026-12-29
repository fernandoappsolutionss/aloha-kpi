// Una sola subida: el extracto que entra a caja (Curva 13 y Contabilidad) sale también hacia Zoho Books,
// para que nadie tenga que subir el mismo archivo allá. Los renglones llegan a Zoho sin asiento
// ('uncategorized'): registrar cada uno sigue necesitando la aprobación en KPI.
import { consultarZoho } from '../zoho-cobranza.mjs'
import { cuentaZoho, extractoZohoHasta } from './zoho.mjs'

// Al importar, Zoho espera el sentido del extracto del banco: crédito = entra dinero, débito = sale.
// Es el contrario del que devuelve al listar (normalizarZoho), que habla del libro. Enviarlo con el del
// libro dejó los extractos del 22-dic-2026 invertidos en Zoho.
export function cuerpoExtracto(accountId, movimientos) {
  const fechas = movimientos.map((m) => m.fecha).sort()
  return {
    account_id: accountId, start_date: fechas[0], end_date: fechas.at(-1),
    transactions: movimientos.map((m) => ({
      transaction_id: m.fitid, date: m.fecha, debit_or_credit: m.monto > 0 ? 'credit' : 'debit', amount: Math.abs(m.monto), description: m.memo,
    })),
  }
}

// Envía a Zoho lo que KPI tiene de una cuenta y Zoho todavía no. null = la cuenta no se lleva en Zoho.
//   repo.marca(cuentaId)      → { tope, enviadoHasta }  último movimiento en KPI y último ya enviado (null = nunca)
//   repo.pendientes(cuentaId, { tope, desdeId, desdeFecha }) → [{ fecha, monto, memo, fitid }]
//   repo.guardarMarca(cuentaId, tope)
// Si Zoho falla, la marca no avanza y la próxima subida de la cuenta lo reintenta.
// shortcut: un solo envío por cuenta; Zoho no documenta un tope de renglones. Si rechaza un extracto grande, partirlo en lotes.
// shortcut: sin candado; dos subidas de la misma cuenta en el mismo segundo enviarían lo mismo dos veces. Hoy sube una sola persona.
export async function enviarPendientes(cuenta, refreshToken, repo, consultar = consultarZoho) {
  const zoho = cuentaZoho(cuenta)
  if (!zoho) return null
  const { tope, enviadoHasta } = await repo.marca(cuenta.id)
  // La primera vez no hay marca y manda la fecha: solo lo posterior al último extracto que Zoho ya tiene.
  // shortcut: lo que el banco asentó con esa misma fecha después de que se subió a Zoho no se envía; sale como diferencia en Día a día.
  const desdeFecha = enviadoHasta === null ? await extractoZohoHasta(zoho, refreshToken, consultar) : null
  if (enviadoHasta === null && !desdeFecha) throw new Error('Zoho no informó hasta qué fecha tiene el extracto de la cuenta')
  const movimientos = await repo.pendientes(cuenta.id, { tope, desdeId: enviadoHasta, desdeFecha })
  if (movimientos.length) await consultar(zoho.orgId, 'bankstatements', {}, refreshToken, cuerpoExtracto(zoho.accountId, movimientos))
  await repo.guardarMarca(cuenta.id, tope)
  return { enviados: movimientos.length }
}
