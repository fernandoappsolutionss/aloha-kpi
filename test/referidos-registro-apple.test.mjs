import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate as siguienteTurno } from 'node:timers/promises'
import { observarRegistroApple } from '../lib/referidos/registro-apple.mjs'

function simular(t, responder) {
  const estados = []
  const previo = globalThis.fetch
  const ventana = globalThis.window = new EventTarget()
  const pagina = globalThis.document = new EventTarget()
  let consultas = 0
  globalThis.fetch = async (url, opciones) => {
    assert.equal(url, '/mi-pase/estado')
    assert.equal(opciones.cache, 'no-store')
    assert.equal(opciones.referrerPolicy, 'no-referrer')
    return responder(++consultas, opciones.signal)
  }
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const cerrar = observarRegistroApple('/mi-pase/estado', estado => estados.push(estado))
  t.after(() => {
    cerrar()
    globalThis.fetch = previo
    delete globalThis.document
    delete globalThis.window
  })
  const avanzar = async () => {
    t.mock.timers.tick(11000)
    await siguienteTurno()
  }
  return { estados, avanzar, ventana, pagina, cerrar, consultas: () => consultas }
}

test('Wallet espera un registro real al regresar y detiene las consultas al confirmarlo', async t => {
  const s = simular(t, n => Response.json({ registrada: n > 1 }))
  await s.avanzar()
  assert.deepEqual(s.estados, [])
  s.pagina.hidden = true
  s.pagina.dispatchEvent(new Event('visibilitychange'))
  await s.avanzar()
  assert.equal(s.consultas(), 1)
  s.pagina.hidden = false
  s.pagina.dispatchEvent(new Event('visibilitychange'))
  s.ventana.dispatchEvent(new Event('focus'))
  assert.deepEqual(s.estados, [])
  await s.avanzar()
  assert.deepEqual(s.estados, ['confirmada'])
  s.ventana.dispatchEvent(new Event('pageshow'))
  await s.avanzar()
  assert.equal(s.consultas(), 2)
})

test('Wallet no confirma al cancelar, limita consultas y reanuda al volver más tarde', async t => {
  let guardada = false
  const s = simular(t, () => Response.json({ registrada: guardada }))
  for (let i = 0; i < 14; i++) await s.avanzar()
  assert.deepEqual(s.estados, ['pendiente'])
  assert.equal(s.consultas(), 7)
  guardada = true
  s.ventana.dispatchEvent(new Event('pageshow'))
  await s.avanzar()
  assert.deepEqual(s.estados, ['pendiente', 'confirmada'])
})

test('Wallet rechaza enlaces vencidos y no confunde un valor de texto con una confirmación', async t => {
  const s = simular(t, n => n === 1 ? Response.json({ registrada: 'true' }) : new Response(null, { status: 404 }))
  await s.avanzar()
  await s.avanzar()
  await s.avanzar()
  assert.deepEqual(s.estados, ['caducada'])
  assert.equal(s.consultas(), 2)
})

test('Wallet recupera una conexión perdida y descarta respuestas al desmontar', async t => {
  let resolver, signal
  const s = simular(t, (n, actual) => {
    if (n <= 7) throw new Error('Sin red')
    signal = actual
    return new Promise(r => { resolver = r })
  })
  for (let i = 0; i < 7; i++) await s.avanzar()
  assert.deepEqual(s.estados, ['error'])
  s.ventana.dispatchEvent(new Event('online'))
  t.mock.timers.tick(100)
  assert.equal(signal.aborted, false)
  s.cerrar()
  assert.equal(signal.aborted, true)
  resolver(Response.json({ registrada: true }))
  s.ventana.dispatchEvent(new Event('focus'))
  await s.avanzar()
  assert.deepEqual(s.estados, ['error'])
  assert.equal(s.consultas(), 8)
})
