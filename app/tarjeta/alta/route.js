// GET /tarjeta/alta?e=<evento>&r=<inscripción> — enlace de la confirmación del
// CRM. De un solo uso; nunca revela la tarjeta de un miembro que ya existía.
import { referidos } from '../../../lib/referidos'

import { entregarTarjeta } from '../../../lib/referidos/entrega'
import { privado, redirigir, vistaPrevia } from '../../../lib/referidos/distribucion.mjs'

export const dynamic = 'force-dynamic'
const UUID = /^[0-9a-f-]{36}$/i

export async function GET(request) {
  if (vistaPrevia(request)) return new Response(null, { status: 204, headers: privado })
  const url = new URL(request.url)
  const eventId = url.searchParams.get('e') || '', registrationId = url.searchParams.get('r') || ''
  const ip = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim()
  if (UUID.test(eventId) && UUID.test(registrationId)) {
    const r = await referidos.consumirAlta({ eventId, registrationId, ip }).catch((error) => { console.error('[tarjeta/alta]', error); return {} })
    if (r.token) return entregarTarjeta(request, r.token)
  }
  return redirigir('/tarjeta/pide-tu-enlace')
}
