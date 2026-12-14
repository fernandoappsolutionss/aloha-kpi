// En iPhone el enlace entrega el pase directamente. Si falla la firma, se
// conserva el acceso a la tarjeta sin volver a consumir el alta del CRM.
import { referidos, baseUrl } from '../../../../../lib/referidos'
import { appleConfig, crearPase } from '../../../../../lib/referidos/wallet-apple.mjs'
import { privado, redirigir, vistaPrevia } from '../../../../../lib/referidos/distribucion.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request, { params }) {
  if (vistaPrevia(request)) return new Response(null, { status: 204, headers: privado })
  const { token } = await params
  const m = await referidos.tarjetaPorToken(token)
  if (!m) return new Response('No encontrado', { status: 404, headers: privado })
  try {
    const config = appleConfig()
    if (config) {
      const pase = crearPase(m, { config, base: baseUrl() })
      await referidos.marcarVista(m.id).catch(() => {})
      return new Response(pase, {
        headers: { ...privado, 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': 'attachment; filename="aloha.pkpass"' },
      })
    }
  } catch { console.error('[wallet apple] No se pudo firmar el pase') }
  return redirigir(`/tarjeta/${m.token}`)
}
