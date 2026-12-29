import { referidos } from '../../../../../../lib/referidos'
import { privado, vistaPrevia } from '../../../../../../lib/referidos/distribucion.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const vacio = (status) => new Response(null, { status, headers: privado })

export async function GET(request, { params }) {
  if (vistaPrevia(request)) return vacio(204)
  const { token } = await params
  if (!/^[\w-]{32}$/.test(token)) return vacio(404)
  try {
    const registrada = await referidos.estadoApple(token)
    if (registrada === null) return vacio(404)
    return Response.json({ registrada }, { headers: privado })
  } catch {
    return vacio(503)
  }
}
