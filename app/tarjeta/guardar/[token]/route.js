import { entregarTarjeta } from '../../../../lib/referidos/entrega'
import { privado, vistaPrevia } from '../../../../lib/referidos/distribucion.mjs'

export const dynamic = 'force-dynamic'

export async function GET(request, { params }) {
  if (vistaPrevia(request)) return new Response(null, { status: 204, headers: privado })
  const { token } = await params
  if (!/^[\w-]{32}$/.test(token)) return new Response(null, { status: 404, headers: privado })
  return entregarTarjeta(request, token)
}
