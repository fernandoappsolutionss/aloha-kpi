// Lee el Excel de novedades de la quincena: el mismo que la administradora envía a Servatec tres días
// antes del 15 y del 30. Dos hojas: colaboradores en la CSS y servicio profesional (aseo por rutinas).
import ExcelJS from 'exceljs'
import { fueraDeKpi } from './planilla.mjs'

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const NO_ES = 'Este archivo no es el Excel de novedades de la quincena. Sube el mismo que envías a Servatec.'
// Errores que la persona puede leer tal cual; cualquier otro es un fallo nuestro.
const fallo = (mensaje) => Object.assign(new Error(mensaje), { legible: true })
const r2 = (n) => Math.round(n * 100) / 100
// ExcelJS entrega texto, número, fórmula ({ result }) o texto con formato ({ richText }).
const valor = (v) => (v && typeof v === 'object' && !(v instanceof Date) ? (v.richText ? v.richText.map((x) => x.text).join('') : v.result ?? v.text ?? '') : v ?? '')
const texto = (v) => String(valor(v)).replace(/\s+/g, ' ').trim()
const plano = (v) => texto(v).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const numero = (v) => { const n = Number(String(valor(v)).replace(/[^\d.,-]/g, '').replace(',', '.')); return Number.isFinite(n) ? r2(n) : 0 }

// Título de la columna en el Excel → campo. «Feuente» viene así escrito en el archivo.
const COLUMNAS = [
  [/^f\w*ente de ingresos$/, 'fuente'], [/^#$/, 'n'], [/^empresa$/, 'empresa'], [/^nombre completo$/, 'nombre'], [/^cedula/, 'cedula'], [/^puesto$/, 'puesto'],
  [/^salario$/, 'salario'], [/^descuentos directos$/, 'descuento'], [/^novedad$/, 'novedad'], [/^\d+ de cada mes \(kpi\)$/, 'bono'], [/^\d+ de cada mes \(rutina/, 'rutinas'],
  [/^departamento$/, 'centro'], [/^monto$/, 'monto'], [/^tipo de contrato$/, 'contrato'], [/^banco$/, 'banco'], [/^cuenta$/, 'tipoCuenta'], [/^numero$/, 'cuenta'], [/^observacion$/, 'observacion'],
]

// Las filas de personas de una hoja. La cabecera se repite antes de cada grupo y la hoja trae además
// tablas sueltas (los niveles de rutinas): solo cuenta la fila con un número entero en «#» y un nombre.
function filas(hoja) {
  const personas = []
  let columnas = null
  hoja?.eachRow((fila) => {
    const celdas = []
    fila.eachCell((celda, i) => { celdas[i] = celda.value })
    const cabecera = {}
    celdas.forEach((v, i) => { const campo = COLUMNAS.find(([re]) => re.test(plano(v)))?.[1]; if (campo) cabecera[campo] = i })
    if (cabecera.nombre) { columnas = cabecera; return }
    if (!columnas || !texto(celdas[columnas.nombre]) || !/^\d+$/.test(texto(celdas[columnas.n]))) return
    personas.push(Object.fromEntries(Object.entries(columnas).map(([campo, i]) => [campo, celdas[i]])))
  })
  return personas
}

export async function leerNovedades(bytes) {
  const libro = new ExcelJS.Workbook()
  try { await libro.xlsx.load(bytes) } catch { throw fallo(NO_ES) }
  let titulo = ''
  libro.eachSheet((hoja) => hoja.eachRow((fila) => fila.eachCell((celda) => { if (!titulo && /quincena de/i.test(texto(celda.value))) titulo = texto(celda.value) })))
  const m = plano(titulo).match(/([12])\S*\s+quincena de (\w+)(?: de)? (\d{4})/)
  const mes = m ? MESES.indexOf(m[2]) + 1 : 0
  if (!mes) throw fallo(NO_ES)
  const hoja = (re) => libro.worksheets.find((h) => re.test(plano(h.name)))
  const comun = (f) => ({ n: Number(texto(f.n)), fuente: texto(f.fuente), empresa: texto(f.empresa), nombre: texto(f.nombre), cedula: texto(f.cedula), puesto: texto(f.puesto), banco: texto(f.banco), tipoCuenta: texto(f.tipoCuenta), cuenta: texto(f.cuenta) })
  const css = filas(hoja(/css/)).map((f) => ({ ...comun(f), salario: numero(f.salario), descuento: texto(f.descuento), novedad: texto(f.novedad), bono: numero(f.bono), observacion: texto(f.observacion) }))
  const aseo = filas(hoja(/servicio/)).map((f) => ({ ...comun(f), centro: texto(f.centro), rutinas: numero(f.rutinas), monto: numero(f.monto), contrato: texto(f.contrato) }))
  if (!css.length) throw fallo(NO_ES)
  // El personal de una empresa que KPI no lleva ni se guarda: solo se cuenta para avisar.
  const colaboradores = css.filter((p) => !fueraDeKpi(p))
  const servicios = aseo.filter((p) => !fueraDeKpi(p))
  const sinSalario = colaboradores.find((c) => c.salario <= 0)
  if (sinSalario) throw fallo(`A ${sinSalario.nombre} le falta el salario en el Excel.`)
  return { titulo, anio: Number(m[3]), mes, quincena: Number(m[1]), colaboradores, servicios, fuera: css.length + aseo.length - colaboradores.length - servicios.length }
}
