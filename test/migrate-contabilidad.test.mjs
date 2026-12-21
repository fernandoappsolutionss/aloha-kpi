import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runMigration } from '../scripts/migrate-contabilidad.mjs'

test('la migración de contabilidad es de solo lectura por defecto', async () => {
  const calls = []
  const client = { query: async (sql) => { calls.push(sql); return { rows: [{ instalada: false }] } } }
  assert.deepEqual(await runMigration(client, { log: () => {} }), { applied: false })
  assert.equal(calls.length, 1)
  assert.doesNotMatch(calls[0], /CREATE TABLE/)
})

test('con apply crea solo las tablas de aprobaciones, de reglas, de sugerencias de IA, de planilla, de envío de extractos a Zoho y de cierres, cada una en su transacción y sin tocar otras', async () => {
  const calls = []
  const client = { query: async (sql) => { calls.push(sql); return { rows: [{ instalada: false }] } } }
  assert.deepEqual(await runMigration(client, { apply: true, log: () => {} }), { applied: true })
  assert.equal(calls.length, 7)
  assert.match(calls[1], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_aprobaciones[\s\S]*COMMIT;\s*$/)
  assert.match(calls[2], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_reglas[\s\S]*UNIQUE \(empresa, patron\)[\s\S]*COMMIT;\s*$/)
  assert.match(calls[3], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_sugerencias_ia[\s\S]*PRIMARY KEY \(empresa, patron\)[\s\S]*COMMIT;\s*$/)
  assert.match(calls[4], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_planilla[\s\S]*PRIMARY KEY \(anio, mes, quincena\)[\s\S]*COMMIT;\s*$/)
  assert.match(calls[5], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_extracto_zoho[\s\S]*cuenta_id INT PRIMARY KEY[\s\S]*COMMIT;\s*$/)
  assert.match(calls[6], /^BEGIN;[\s\S]*CREATE TABLE IF NOT EXISTS contabilidad_cierres[\s\S]*PRIMARY KEY \(empresa, mes\)[\s\S]*COMMIT;\s*$/)
  for (const sql of calls.slice(1)) assert.doesNotMatch(sql, /DROP|ALTER|TRUNCATE|DELETE FROM|UPDATE /i)
})
