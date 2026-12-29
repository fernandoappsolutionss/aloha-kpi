import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { esRutaContabilidad, seccionesContabilidad, accesoContabilidad } from '../components/contabilidad-navigation.mjs'
import { hrefActivo } from '../components/nav-activo.mjs'

test('Contabilidad reúne el día a día, la curva de la caja y el cierre, según el acceso de cada persona', () => {
  const todo = seccionesContabilidad({ capabilities: { viewContabilidad: true, viewCaja: true } })
  assert.deepEqual(todo.map(({ label, href }) => [label, href]), [
    ['Día a día', '/dashboard/contabilidad'], ['Curva 13 · Caja', '/dashboard/caja'], ['Planilla', '/dashboard/contabilidad/planilla'], ['Comprobantes y cartas', '/dashboard/contabilidad/personal'], ['SIPE e Informe 03', '/dashboard/contabilidad/sipe'], ['Cierre mensual', '/dashboard/contabilidad/cierre'], ['Paquete anual', '/dashboard/contabilidad/anual']])
  assert.deepEqual(seccionesContabilidad({ capabilities: { viewCaja: true } }).map(({ href }) => href), ['/dashboard/caja'], 'los socios solo ven la curva')
  assert.deepEqual(seccionesContabilidad(null), [])
})

test('el menú trae un solo acceso y lo deja activo en las tres pantallas', () => {
  assert.deepEqual(accesoContabilidad({ canViewContabilidad: true, canViewCaja: true }).map(({ label, href }) => [label, href]), [['Contabilidad', '/dashboard/contabilidad']])
  assert.deepEqual(accesoContabilidad({ canViewCaja: true }).map(({ label, href }) => [label, href]), [['Curva 13 · Caja', '/dashboard/caja']])
  assert.deepEqual(accesoContabilidad({}), [])
  const menu = ['/dashboard', '/dashboard/zoho', '/dashboard/contabilidad', '/perfil']
  for (const path of ['/dashboard/contabilidad', '/dashboard/contabilidad/cierre', '/dashboard/contabilidad/planilla', '/dashboard/contabilidad/personal', '/dashboard/contabilidad/sipe', '/dashboard/contabilidad/anual', '/dashboard/caja']) {
    assert.equal(esRutaContabilidad(path), true)
    assert.equal(hrefActivo(path, menu), '/dashboard/contabilidad')
  }
  assert.equal(hrefActivo('/dashboard/caja', ['/dashboard', '/dashboard/caja']), '/dashboard/caja', 'quien solo ve la caja conserva su enlace')
  assert.equal(hrefActivo('/dashboard/caja', ['/dashboard']), '/dashboard')
  for (const path of ['/dashboard/cajas', '/dashboard/contabilidades', '/dashboard', '', null]) assert.equal(esRutaContabilidad(path), false)
})

test('las tres pantallas muestran las secciones y el día a día permite subir el extracto', () => {
  const leer = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
  for (const f of ['app/dashboard/caja/page.js', 'app/dashboard/contabilidad/page.js', 'app/dashboard/contabilidad/cierre/page.js', 'app/dashboard/contabilidad/planilla/page.js', 'app/dashboard/contabilidad/personal/page.js', 'app/dashboard/contabilidad/sipe/page.js', 'app/dashboard/contabilidad/anual/page.js']) assert.match(leer(f), /<ContabilidadNavigation \/>/, f)
  assert.match(leer('app/dashboard/contabilidad/page.js'), /<ImportarExtracto onCambio=\{cargar\} \/>/)
  assert.match(leer('components/Sidebar.js'), /\.\.\.accesoContabilidad\(access\)/)
})
