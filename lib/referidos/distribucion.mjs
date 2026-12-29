// Tener credenciales de Google no implica permiso para distribuir pases.
export const googleDisponible = (env = process.env) => env.GOOGLE_WALLET_PUBLICADO === 'true'

export function plataforma(userAgent = '') {
  if (/\b(iPhone|iPod)\b/i.test(userAgent)) return 'apple'
  if (/\bAndroid\b/i.test(userAgent)) return 'google'
  return 'web'
}

// Nunca consumir el alta de un solo uso por una vista previa o una precarga.
export function vistaPrevia(request) {
  const h = request.headers
  return request.method === 'HEAD' ||
    ['purpose', 'sec-purpose', 'x-purpose', 'x-moz'].some(k => /prefetch|prerender|preview/i.test(h.get(k) || '')) ||
    /bot\b|crawler|spider|scanner|preview|facebookexternalhit|^WhatsApp\/|GoogleImageProxy|SafeLinks|Proofpoint|Mimecast/i.test(h.get('user-agent') || '')
}

export const privado = {
  'cache-control': 'private, no-store',
  'referrer-policy': 'no-referrer',
  'x-robots-tag': 'noindex, nofollow, noarchive',
  vary: 'User-Agent',
}

export function redirigir(location) {
  return new Response(null, { status: 302, headers: { ...privado, location } })
}

export function destinoTarjeta(token, userAgent, { apple, google }) {
  const dispositivo = plataforma(userAgent)
  const id = encodeURIComponent(token)
  // La tarjeta queda visible detrás de Wallet y comprueba el registro al volver.
  if (dispositivo === 'apple' && apple) return `/tarjeta/${id}?wallet=apple`
  if (dispositivo === 'google' && google) return `/api/wallet/google/${id}`
  return `/tarjeta/${id}`
}
