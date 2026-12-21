import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { cargarEnv, conCliente } from './migrate-caja.mjs'

// Cada una crea su tabla solo si no existe: se pueden volver a correr.
export const MIGRACIONES = ['2026-12-16-contabilidad-aprobaciones.sql', '2026-12-16-contabilidad-reglas.sql', '2026-12-17-contabilidad-sugerencias-ia.sql', '2026-12-18-contabilidad-planilla.sql', '2026-12-20-contabilidad-extracto-zoho.sql', '2026-12-20-contabilidad-cierres.sql']

export async function runMigration(client, { apply = false, log = console.log } = {}) {
  const { rows: [r] } = await client.query("SELECT to_regclass('public.contabilidad_aprobaciones') IS NOT NULL AS aprobaciones, to_regclass('public.contabilidad_reglas') IS NOT NULL AS reglas, to_regclass('public.contabilidad_sugerencias_ia') IS NOT NULL AS sugerencias_ia, to_regclass('public.contabilidad_planilla') IS NOT NULL AS planilla, to_regclass('public.contabilidad_extracto_zoho') IS NOT NULL AS extracto_zoho, to_regclass('public.contabilidad_cierres') IS NOT NULL AS cierres")
  log(JSON.stringify({ modo: apply ? 'aplicar' : 'solo-lectura', ...r }))
  if (!apply) return { applied: false }
  try {
    // Cada archivo trae BEGIN/COMMIT. No dividir por punto y coma.
    for (const archivo of MIGRACIONES) await client.query(readFileSync(new URL(`../db/migrations/${archivo}`, import.meta.url), 'utf8'))
    log('Tablas contabilidad_aprobaciones, contabilidad_reglas, contabilidad_sugerencias_ia, contabilidad_planilla, contabilidad_extracto_zoho y contabilidad_cierres listas.')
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
