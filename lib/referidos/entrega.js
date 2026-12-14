import { appleConfig } from './wallet-apple.mjs'
import { googleConfig } from './wallet-google.mjs'
import { destinoTarjeta, googleDisponible, redirigir } from './distribucion.mjs'

// Misma entrega desde la confirmación del CRM, el correo y el centro.
export function entregarTarjeta(request, token) {
  return redirigir(destinoTarjeta(token, request.headers.get('user-agent'), {
    apple: Boolean(appleConfig()), google: googleDisponible() && Boolean(googleConfig()),
  }))
}
