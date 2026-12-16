import { redirect } from 'next/navigation'
import { requireCurrentCaja } from '../../../lib/auth'
import { puedeDirigirCaja } from '../../../lib/caja/direccion.mjs'

// El cruce lee de Zoho cuatro cuentas en vivo (cola de 700 ms por petición).
export const maxDuration = 60

export default async function ContabilidadLayout({ children }) {
  // Master y administradora. Va fuera del try: redirect() funciona lanzando.
  const u = await requireCurrentCaja().catch(() => null)
  if (!puedeDirigirCaja(u)) redirect('/dashboard')
  return children
}
