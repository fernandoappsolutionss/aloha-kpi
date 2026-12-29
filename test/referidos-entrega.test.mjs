import test from 'node:test'
import assert from 'node:assert/strict'
import { destinoTarjeta, googleDisponible, redirigir, vistaPrevia } from '../lib/referidos/distribucion.mjs'
import { claseElegible, CUENTA_PA } from '../lib/referidos/reglas.mjs'

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148'
const android = 'Mozilla/5.0 (Linux; Android 15; Pixel 8) Mobile Safari/537.36'
const ambas = { apple: true, google: true }
test('enlace del CRM o del centro abre la Wallet compatible, o la tarjeta si no hay una disponible', () => {
  assert.equal(destinoTarjeta('xyz', iphone, ambas), '/tarjeta/xyz?wallet=apple')
  assert.equal(destinoTarjeta('xyz', android, ambas), '/api/wallet/google/xyz')
  assert.equal(destinoTarjeta('xyz', android, { apple: true }), '/tarjeta/xyz')
  assert.equal(destinoTarjeta('xyz', iphone, { google: true }), '/tarjeta/xyz')
  assert.equal(destinoTarjeta('xyz', 'Macintosh', ambas), '/tarjeta/xyz')
  assert.equal(destinoTarjeta('xyz', null, ambas), '/tarjeta/xyz')
  assert.equal(googleDisponible({ GOOGLE_WALLET_ISSUER_ID: '123' }), false)
  assert.equal(googleDisponible({ GOOGLE_WALLET_PUBLICADO: 'false' }), false)
  assert.equal(googleDisponible({ GOOGLE_WALLET_PUBLICADO: 'true' }), true)
  const r = redirigir('https://pay.google.com/gp/v/save/PASE')
  assert.equal(r.status, 302)
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer')
  assert.match(r.headers.get('cache-control'), /no-store/)
})
test('las vistas previas no gastan el enlace de alta', () => {
  const visita = (ua, headers = {}, method = 'GET') => vistaPrevia(new Request('https://example.com/tarjeta/alta', { method, headers: { 'user-agent': ua, ...headers } }))
  assert.equal(visita(iphone), false)
  assert.equal(visita(android), false)
  assert.equal(visita(iphone, {}, 'HEAD'), true)
  assert.equal(visita(android, { 'sec-purpose': 'prefetch;prerender' }), true)
  assert.equal(visita('WhatsApp/2.24'), true)
  assert.equal(visita('facebookexternalhit/1.1'), true)
  assert.equal(visita('Googlebot/2.1'), true)
})
test('bonos nuevos desde el 14 de diciembre a medianoche de Panamá', () => {
  const config = { crm_account_id: CUENTA_PA, activo: true, activo_desde: '2026-12-14' }
  assert.equal(claseElegible(config, '2026-12-14T04:59:59Z'), false)
  assert.equal(claseElegible(config, new Date('2026-12-14T05:00:00Z')), true)
  assert.equal(claseElegible(config, '2026-12-14'), true)
  assert.equal(claseElegible(config, 'inválida'), false)
})
