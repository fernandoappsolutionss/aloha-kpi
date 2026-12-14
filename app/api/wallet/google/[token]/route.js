// Solo un emisor publicado puede distribuir pases a las familias.
import { referidos, baseUrl } from '../../../../../lib/referidos'
import { enlaceGuardar, googleConfig } from '../../../../../lib/referidos/wallet-google.mjs'
import { enviarWallet } from '../../../../../lib/referidos/wallet'
import { googleDisponible, privado, redirigir, vistaPrevia } from '../../../../../lib/referidos/distribucion.mjs'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

export async function GET(request, { params }) {
  if (vistaPrevia(request)) return new Response(null, { status: 204, headers: privado })
  const tarjeta = await referidos.tarjetaPorToken((await params).token)
  if (!tarjeta) return new Response('No encontrado', { status: 404, headers: privado })
  const config = googleConfig()
  if (config && googleDisponible()) {
    try {
      const r = await enviarWallet(tarjeta.id, { esperar: true, crearGoogle: true, emisionEsperada: tarjeta.emision })
      if (r.ok) {
        const enlace = await enlaceGuardar(r.miembro, { config, base: baseUrl() })
        await referidos.marcarVista(tarjeta.id).catch(() => {})
        return redirigir(enlace)
      }
    } catch { console.error('[wallet google] No se pudo preparar el pase') }
  }
  return redirigir(`/tarjeta/${tarjeta.token}`)
}
