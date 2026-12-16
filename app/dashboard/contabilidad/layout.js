import { redirect } from 'next/navigation'
import { requireCurrentMaster } from '../../../lib/auth'

// El cruce lee de Zoho cuatro cuentas en vivo (cola de 700 ms por petición).
export const maxDuration = 60

export default async function ContabilidadLayout({ children }) {
  try { await requireCurrentMaster() } catch { redirect('/dashboard') }
  return children
}
