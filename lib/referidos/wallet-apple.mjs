// Apple Wallet: pase storeCard firmado con el certificado de Pass Type ID.
// Sin las variables de entorno, Wallet de Apple queda apagado y la tarjeta web
// funciona igual.
import http2 from 'node:http2'
import { timingSafeEqual } from 'node:crypto'
import { PKPass } from 'passkit-generator'
import { IMAGENES_PASE } from './pase-imagenes.mjs'
import { centavos } from './reglas.mjs'
import { invitacion, textoBonosPase } from './invitacion.mjs'

const pem = (v) => (v ? Buffer.from(v, 'base64').toString('utf8') : '')

export function appleConfig(env = process.env) {
  const c = {
    passTypeId: env.APPLE_PASS_TYPE_ID, teamId: env.APPLE_TEAM_ID,
    cert: pem(env.APPLE_PASS_CERT_PEM), key: pem(env.APPLE_PASS_KEY_PEM), wwdr: pem(env.APPLE_WWDR_PEM),
  }
  return c.passTypeId && c.teamId && c.cert && c.key && c.wwdr ? c : null
}

// El serial lleva la emisión: al reemitir, el pase anterior queda huérfano.
export const serialDe = (m) => `${m.id}-${m.emision}`

export function crearPase(m, { config, base }) {
  const { enlace, whatsapp } = invitacion(base, m.codigo)
  const bonos = textoBonosPase(m)
  const pass = new PKPass(
    Object.fromEntries(Object.entries(IMAGENES_PASE).map(([nombre, b64]) => [nombre, Buffer.from(b64, 'base64')])),
    { wwdr: config.wwdr, signerCert: config.cert, signerKey: config.key },
    {
      formatVersion: 1,
      passTypeIdentifier: config.passTypeId,
      teamIdentifier: config.teamId,
      serialNumber: serialDe(m),
      organizationName: 'ALOHA Mental Arithmetic',
      description: 'Tarjeta ALOHA de referidos',
      sharingProhibited: true,
      logoText: 'ALOHA',
      foregroundColor: 'rgb(0, 85, 109)',
      backgroundColor: 'rgb(255, 255, 255)',
      labelColor: 'rgb(73, 180, 57)',
      webServiceURL: `${base}/api/wallet/apple`,
      authenticationToken: m.apple_auth,
    },
  )
  pass.type = 'storeCard'
  pass.primaryFields.push({ key: 'saldo', label: 'SALDO', value: centavos(m.saldo_cent), changeMessage: 'Tu saldo ALOHA ahora es %@' })
  pass.secondaryFields.push({ key: 'nombre', label: 'TITULAR', value: m.nombre || 'Familia ALOHA' })
  pass.auxiliaryFields.push({ key: 'codigo', label: 'CÓDIGO', value: m.codigo.toUpperCase() })
  pass.backFields.push(
    { key: 'invitar', label: 'Invita a una familia', value: whatsapp, attributedValue: `<a href="${whatsapp}">Invitar por WhatsApp</a>` },
    { key: 'enlace', label: 'Tu enlace de invitación', value: enlace, dataDetectorTypes: ['PKDataDetectorTypeLink'] },
    ...(bonos ? [{ key: 'bonos', label: 'Así ganas saldo', value: bonos }] : []),
    { key: 'reglas', label: 'Cómo funciona', value: 'Muestra el QR o comparte el enlace para que otra familia reserve su clase de prueba. Pide en tu centro ALOHA que descuenten tu saldo de la mensualidad.' },
  )
  pass.setBarcodes({ format: 'PKBarcodeFormatQR', message: enlace, messageEncoding: 'iso-8859-1' })
  return pass.getAsBuffer()
}

// Authorization: ApplePass <token>, comparado en tiempo constante.
export function authValida(header, esperado) {
  const recibido = String(header || '').replace(/^ApplePass\s+/i, '')
  const a = Buffer.from(recibido), b = Buffer.from(String(esperado || ''))
  return a.length === b.length && a.length >= 16 && timingSafeEqual(a, b)
}

// Push vacío: le dice al teléfono que pida el pase nuevo. Devuelve los tokens
// que APNs dio por muertos (410) para borrarlos.
export async function avisarDispositivos(pushTokens, config) {
  if (!pushTokens.length) return { muertos: [], ok: true }
  const cliente = http2.connect('https://api.push.apple.com', { cert: config.cert, key: config.key })
  const muertos = []
  let ok = true
  try {
    await Promise.all(pushTokens.map((token) => new Promise((resolve) => {
      const req = cliente.request({ ':method': 'POST', ':path': `/3/device/${token}`, 'apns-topic': config.passTypeId, 'apns-push-type': 'background', 'apns-priority': '5' })
      req.setTimeout(10000, () => { ok = false; req.close(); resolve() })
      req.on('response', (h) => { if (h[':status'] === 410) muertos.push(token); else if (h[':status'] !== 200) ok = false })
      req.on('error', () => { ok = false; resolve() })
      req.on('close', resolve)
      req.end('{}')
    })))
  } finally { cliente.close() }
  return { muertos, ok }
}
