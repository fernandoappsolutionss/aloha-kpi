// Documentos del personal (actividades 5 a 7 de Servatec): comprobante de pago de la quincena, cartas de
// trabajo, preaviso y despido, y el borrador de liquidación. Todo sale de las novedades de la quincena;
// lo que el Excel no trae (fecha de ingreso, causa) lo escribe la administradora al armar el documento.
import { TASAS, borrador, rentaQuincenal } from './planilla.mjs'

const r2 = (n) => Math.round(n * 100) / 100
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const usd = (n) => `B/. ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const ES_FECHA = /^\d{4}-\d{2}-\d{2}$/

// '2026-12-20' → «20 de diciembre de 2026». Sin fecha deja la raya para llenarla a mano.
export const fechaLarga = (iso) => (ES_FECHA.test(iso || '') ? `${Number(iso.slice(8))} de ${MESES[Number(iso.slice(5, 7)) - 1]} de ${iso.slice(0, 4)}` : '__________')

// Las personas en la CSS de una quincena, con lo que necesita un comprobante o una carta. Lleva la cédula
// (va impresa en el documento); la cuenta de banco no.
export const personas = (datos) => (datos?.colaboradores || []).map((c) => ({ nombre: c.nombre, cedula: c.cedula, puesto: c.puesto, empresa: c.empresa, salario: c.salario, ...borrador(c, datos.periodo) }))

const cierre = (p, f) => ['Atentamente,', '', '______________________________', f.firma || '', f.cargo || '', p.empresa].filter((x, i) => i < 3 || x)
const acuse = ['', 'Recibido por: ______________________________    Fecha: ______________']

// El texto de una carta: { titulo, parrafos }. `f` son los campos que escribe la administradora.
export function carta(tipo, p, f = {}) {
  const quien = `${p.nombre}, con cédula de identidad personal ${p.cedula}`
  const fecha = `Panamá, ${fechaLarga(f.hoy)}`
  if (tipo === 'trabajo') {
    const ss = r2(p.salario * TASAS.seguroSocial), se = r2(p.salario * TASAS.seguroEducativo), renta = r2(rentaQuincenal(p.salario) * 2), directo = r2(p.descuento * 2)
    return {
      titulo: 'Carta de trabajo',
      parrafos: [fecha, f.dirigida || 'A quien concierne:',
        `Por este medio certificamos que ${quien}, labora en ${p.empresa} desde el ${fechaLarga(f.ingreso)} y ocupa el puesto de ${p.puesto}, con un salario mensual de ${usd(p.salario)}.`,
        `De su salario mensual se descuentan: seguro social ${usd(ss)}, seguro educativo ${usd(se)}, impuesto sobre la renta ${usd(renta)}${directo ? ` y descuentos directos ${usd(directo)}` : ''}. Su salario neto mensual es de ${usd(r2(p.salario - ss - se - renta - directo))}.`,
        'Esta carta se expide a solicitud de la persona interesada.', ...cierre(p, f)],
    }
  }
  if (tipo === 'preaviso') {
    return {
      titulo: 'Carta de preaviso',
      parrafos: [fecha, `Señor(a) ${p.nombre}`, `Cédula ${p.cedula}`,
        `Por este medio le notificamos que su relación de trabajo con ${p.empresa}, en el puesto de ${p.puesto}, terminará el ${fechaLarga(f.salida)}.`,
        'Esta notificación se le entrega con los treinta días de anticipación que establece el artículo 212 del Código de Trabajo.',
        'Al terminar la relación de trabajo se le pagarán las prestaciones que le corresponden conforme a la ley.', ...cierre(p, f), ...acuse],
    }
  }
  return {
    titulo: 'Carta de despido',
    parrafos: [fecha, `Señor(a) ${p.nombre}`, `Cédula ${p.cedula}`,
      `Por este medio le notificamos que ${p.empresa} da por terminada su relación de trabajo, en el puesto de ${p.puesto}, a partir del ${fechaLarga(f.salida)}, por la siguiente causa:`,
      f.causa || '____________________________________________________________',
      'Esta notificación se hace por escrito, con la fecha y la causa específica del despido, como lo exige el artículo 214 del Código de Trabajo.',
      'Se le pagarán las prestaciones que le corresponden conforme a la ley.', ...cierre(p, f), ...acuse],
  }
}

// Días entre dos fechas, contando las dos.
const dias = (desde, hasta) => Math.round((Date.parse(hasta) - Date.parse(desde)) / 86400000) + 1
const meses = (desde, hasta) => dias(desde, hasta) / (365 / 12)

// Las tres partidas del décimo cubren 16-dic a 15-abr, 16-abr a 15-ago y 16-ago a 15-dic (Decreto de Gabinete 221 de 1971).
export function inicioPartida(salida) {
  const a = Number(salida.slice(0, 4))
  return [`${a}-12-16`, `${a}-08-16`, `${a}-04-16`, `${a - 1}-12-16`].find((d) => d <= salida)
}

// Indemnización por despido injustificado (art. 225, relaciones iniciadas desde la Ley 44 de 1995):
// 3,4 semanas por año en los diez primeros y una semana por cada año posterior, con su parte proporcional.
export const semanasIndemnizacion = (anios) => (anios <= 10 ? anios * 3.4 : 34 + (anios - 10))

export const CAUSAS = Object.freeze({ renuncia: 'Renuncia', mutuo: 'Mutuo acuerdo', justificado: 'Despido con causa justificada', injustificado: 'Despido sin causa justificada' })

// Borrador de liquidación de una persona con contrato por tiempo indefinido. No es una orden de pago.
// shortcut: usa el salario de hoy para todo el periodo; la ley pide promedios cuando el salario varió
// (arts. 54, 149 y 226). Se cambia cuando KPI guarde el historial de salarios de cada persona.
// shortcut: no calcula la renta, el preaviso no dado ni lo ya aportado al fondo de cesantía; van en `pendiente`.
export function liquidacion({ salario, ingreso, salida, causa, vacacionesDesde, salarioPendiente = 0 }) {
  if (![ingreso, salida].every((d) => ES_FECHA.test(d || '')) || salida < ingreso || !(salario > 0) || !CAUSAS[causa]) return null
  const desdeVac = ES_FECHA.test(vacacionesDesde || '') && vacacionesDesde >= ingreso && vacacionesDesde <= salida ? vacacionesDesde : ingreso
  const desdeDecimo = [inicioPartida(salida), ingreso].sort().at(-1)
  const anios = dias(ingreso, salida) / 365
  const semanal = salario * 12 / 52
  const pendiente = r2(Number(salarioPendiente) || 0)
  const vacaciones = r2(salario * meses(desdeVac, salida) / 11) // art. 54: un día por cada once
  const decimo = r2(salario * meses(desdeDecimo, salida) / 12)
  const prima = r2(semanal * anios) // art. 224: una semana por año, cualquiera sea la causa
  const indemnizacion = causa === 'injustificado' ? r2(semanal * semanasIndemnizacion(anios)) : 0
  const seguroSocial = r2((pendiente + vacaciones) * TASAS.seguroSocial + decimo * TASAS.seguroSocialDecimo)
  const seguroEducativo = r2((pendiente + vacaciones) * TASAS.seguroEducativo)
  const bruto = r2(pendiente + vacaciones + decimo + prima + indemnizacion)
  return {
    anios: r2(anios), desdeVac, desdeDecimo,
    conceptos: [
      ['Salario pendiente de pago', pendiente],
      [`Vacaciones proporcionales (desde el ${fechaLarga(desdeVac)})`, vacaciones],
      [`Décimo tercer mes proporcional (desde el ${fechaLarga(desdeDecimo)})`, decimo],
      ['Prima de antigüedad', prima],
      ['Indemnización', indemnizacion],
    ].filter(([, monto]) => monto > 0),
    bruto, seguroSocial, seguroEducativo, neto: r2(bruto - seguroSocial - seguroEducativo),
    pendiente: [
      'No incluye el impuesto sobre la renta.',
      'La prima de antigüedad y la indemnización van sin descuentos: confírmalo con el contador.',
      'Usa el salario actual para todo el periodo. Si el salario cambió o hubo comisiones, la ley pide promedios.',
      'Resta lo que ya se haya aportado al fondo de cesantía y suma el preaviso si no se dio.',
    ],
  }
}
