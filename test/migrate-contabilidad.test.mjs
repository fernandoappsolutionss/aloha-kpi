import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runMigration } from '../scripts/migrate-contabilidad.mjs'

test('la migración del historial de aprobaciones es de solo lectura por defecto', async () => {
  const calls = []
  const client = { query: async (sql) => { calls.push(sql); return { rows: [{ instalada: false }] } } }
  assert.deepEqual(await runMigration(client, { log: () => {} }), { applied: false })
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0], /CREATE TABLE/)
})

test('con apply crea solo la tabla de aprobaciones, en una transacción y sin tocar otras', async () => {
  const calls = []
  const client = { query: async (sql) => { calls.push(sql); return { rows: [{ instalada: false }] } } }
  assert.deepEqual(await runMigration(client, { apply: true, log: () => {} }), { applied: true })
  assert.equal(calls.length, 2)
  assert.match(calls[1], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_aprobaciones[\s\S]*COMMIT;\s*$/)
  assert.doesNotMatch(calls[1], /DROP|ALTER|TRUNCATE|DELETE FROM|UPDATE /i)
})
