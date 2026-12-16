// Efectivo cobrado en los centros que todavía no llega al banco. En Zoho cada centro tiene
// una cuenta «Fondos sin depositar»: entra cada cobro en efectivo y sale cada depósito al banco.
import { normalizarZoho } from './cruce.mjs'

const r2 = (n) => Math.round(n * 100) / 100
export const esFondoSinDepositar = (nombre) => /sin deposit/i.test(String(nombre || ''))

// movimientos: GET /banktransactions de la cuenta de fondos, de los últimos días.
export function resumenFondo(saldo, movimientos) {
  const m = movimientos.map(normalizarZoho).filter((z) => z.fecha && z.monto)
  const salidas = m.filter((z) => z.monto < 0)
  const fecha = salidas.map((z) => z.fecha).sort().at(-1) || null
  // Lo cobrado el mismo día del depósito se da por depositado: Zoho no trae la hora.
  const cobros = m.filter((z) => z.monto > 0 && (!fecha || z.fecha > fecha))
  const cobrado = r2(cobros.reduce((s, z) => s + z.monto, 0))
  return {
    saldo: r2(saldo),
    deposito: fecha && { fecha, monto: r2(-salidas.filter((z) => z.fecha === fecha).reduce((s, z) => s + z.monto, 0)) },
    cobros: cobros.length, cobrado, desde: cobros.map((z) => z.fecha).sort()[0] || null,
    // Efectivo de antes del último depósito que sigue figurando sin depositar.
    anterior: Math.max(0, r2(saldo - cobrado)),
  }
}
