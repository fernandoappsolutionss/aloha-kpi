import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { cargarEnv, conCliente } from './migrate-caja.mjs'

export async function runMigration(client, { apply = false, log = console.log } = {}) {
  const { rows: [r] } = await client.query("SELECT to_regclass('public.contabilidad_aprobaciones') IS NOT NULL AS instalada")
  log(JSON.stringify({ modo: apply ? 'aplicar' : 'solo-lectura', ...r }))
  if (!apply) return { applied: false }
  try {
    // El archivo trae BEGIN/COMMIT. No dividir por punto y coma.
    await client.query(readFileSync(new URL('../db/migrations/2026-12-16-contabilidad-aprobaciones.sql', import.meta.url), 'utf8'))
    log('Tabla contabilidad_aprobaciones lista.')
    return { applied: true }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {})
    throw error
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  if (process.argv.slice(2).some((x) => x !== '--apply')) throw new Error('Uso: node scripts/migrate-contabilidad.mjs [--apply]')
  cargarEnv()
  await conCliente((c) => runMigration(c, { apply: process.argv.includes('--apply') }))
}
