// Mapa de obligaciones legales y fiscales (16-dic-2026). Es para validar con un contador y un
// abogado de cada país: las fechas salen de aplicar cada regla al año, no del calendario oficial.
// dia: número o 'fin' (último día del mes); meses: los que aplican (todos si falta); fecha: una sola vez.
// quien: null = nadie lo tiene asignado hoy. seguro: false = dato probable, sin fuente oficial leída.
// Datos de las sociedades (inscripción, agente residente, planillas): los dio la administradora el 17-dic-2026.
const PA = 'Panamá', VE = 'Venezuela'
const SERVATEC = 'Servatec', SIOLE = 'Lic. Siole'

export const OBLIGACIONES = [
  { pais: PA, nombre: 'Impuesto municipal del mes (Panamá, San Miguelito, La Chorrera y David)', dia: 'fin', quien: SERVATEC, multa: '20% de recargo', seguro: true },
  { pais: PA, nombre: 'Planilla de la CSS del mes anterior (SIPE)', dia: 'fin', quien: SERVATEC, multa: 'B/.10 por error en la planilla; recargos por mora sin verificar', seguro: true, nota: 'Dos planillas: F&F (1 persona) y Movemedia (9, que trabajan para F&F y Altavia). Altavia no tiene número patronal' },
  { pais: PA, nombre: 'Tasa única de F&F, Altavia y Movemedia (B/.300 cada una)', meses: [7], dia: 15, quien: SERVATEC, multa: 'B/.50 de recargo; con 3 períodos impagos se suspende la sociedad', seguro: true, nota: 'Las tres se inscribieron entre enero y junio. La de 2026 se pagó el 16 de junio' },
  { pais: PA, nombre: 'Renta del año anterior', meses: [3], dia: 31, quien: SERVATEC, multa: 'B/.500 a B/.1.000 por presentar tarde', seguro: true, nota: 'La refrenda un contador público autorizado' },
  { pais: PA, nombre: 'Impuesto de Aviso de Operación (2% del capital, mínimo B/.100)', meses: [3], dia: 31, quien: SERVATEC, multa: 'Recargos de la renta', seguro: false },
  { pais: PA, nombre: 'Declaración municipal anual de ingresos', meses: [3], dia: 31, quien: SERVATEC, multa: '10% de recargo', seguro: true, nota: 'En 2026 el Municipio de Panamá la prorrogó al 30 de abril' },
  { pais: PA, nombre: 'Impuesto estimado de renta', meses: [6, 9], dia: 30, quien: SERVATEC, multa: 'Recargos e intereses', seguro: true },
  { pais: PA, nombre: 'Impuesto estimado de renta', meses: [12], dia: 31, quien: SERVATEC, multa: 'Recargos e intereses', seguro: true },
  { pais: PA, nombre: 'Décimo tercer mes', meses: [4, 8, 12], dia: 15, quien: SERVATEC, multa: '10% de recargo si se paga tarde', seguro: false },
  { pais: PA, nombre: 'La cuota patronal de la CSS sube de 13,25% a 14,25%', fecha: '2027-03-01', quien: SERVATEC, multa: '—', seguro: false },
  { pais: PA, nombre: 'Planilla 03 de la DGI (empleados y salarios)', cuando: 'Cada mes, dentro de los 60 días después de la planilla de la CSS', quien: SERVATEC, multa: 'B/.100, 500 o 1.000 según ingresos', seguro: true },
  { pais: PA, nombre: 'Informes 43 (compras) y 1027 (ventas)', cuando: 'No aplica: solo obligan con ingresos de B/.1.000.000 o activos de B/.3.000.000 el año anterior, y ninguna empresa llegó en 2025. Revisar cada enero', quien: SERVATEC, multa: 'B/.1.000 a 5.000', seguro: true },
  { pais: PA, nombre: 'Factura electrónica con PAC', cuando: 'Obligatoria desde el 1-ene-2026 con ingresos de B/.36.001 o más', quien: null, multa: 'Sanciones de facturación', seguro: false, nota: 'No consta si se emite por un PAC' },
  { pais: PA, nombre: 'Agente residente de cada S.A.', cuando: 'Permanente', quien: 'Lic. Juan Carlos Cedeño Peña', multa: 'Sin agente la sociedad no opera en regla', seguro: false, nota: 'El mismo para F&F, Altavia y Movemedia' },
  { pais: PA, nombre: 'Beneficiario final (Ley 129 de 2020)', cuando: 'A los 15 días hábiles de cada cambio de dueños', quien: null, multa: 'B/.1.000 a 50.000 más B/.500 diarios', seguro: true },
  { pais: PA, nombre: 'Registro de contratos en MITRADEL', cuando: 'Al contratar', quien: null, multa: 'B/.50 a 200 si se repite', seguro: false },

  { pais: VE, nombre: 'FAOV, IVSS y Régimen de Empleo', dia: 5, quien: null, multa: 'Recargos', seguro: false, nota: 'Primeros 5 días hábiles' },
  { pais: VE, nombre: 'Enterar las retenciones de ISLR', dia: 10, quien: null, multa: 'Hasta 1.000% si se entera después de una fiscalización', seguro: false },
  { pais: VE, nombre: 'IVA del mes anterior, con libros de compras y ventas', dia: 15, quien: SIOLE, multa: 'Multas, intereses y posible cierre', seguro: false },
  { pais: VE, nombre: 'Anticipo municipal de Valencia', dia: 20, quien: null, multa: '500 UT municipales por declarar tarde', seguro: true },
  { pais: VE, nombre: 'INCES 2% del trimestre', meses: [1, 4, 7, 10], dia: 8, quien: null, multa: 'Recargos', seguro: true, nota: '5 días hábiles después del trimestre' },
  { pais: VE, nombre: 'Declaración municipal definitiva de Valencia', meses: [1], dia: 20, quien: null, multa: '500 UT municipales', seguro: true },
  { pais: VE, nombre: 'ISLR del año anterior, ajuste por inflación y 3% de activos fijos', meses: [3], dia: 31, quien: SIOLE, multa: 'Multas del Código Tributario', seguro: false, nota: 'El ajuste se cobra aparte; lo firma un contador público colegiado' },
  { pais: VE, nombre: 'Asamblea anual que aprueba los estados financieros', meses: [3], dia: 31, quien: null, multa: '—', seguro: false, nota: 'Según estatutos' },
  { pais: VE, nombre: 'Empieza la facturación nueva del SENIAT', fecha: '2027-04-19', quien: SIOLE, multa: 'Cierre por facturar mal', seguro: false, nota: 'Siole espera la aplicación del SENIAT' },
  { pais: VE, nombre: 'ISLR estimado (6 porciones mensuales)', meses: [6], dia: 30, quien: null, multa: 'Multas del Código Tributario', seguro: false, nota: 'Segunda quincena de junio' },
  { pais: VE, nombre: 'IVA de los cursos y de las regalías', cuando: 'Por definir: sin inscripción en el Ministerio de Educación probablemente pagan 16%', quien: null, multa: 'Impuesto atrasado más multa', seguro: false },
  { pais: VE, nombre: 'Contribución de pensiones (9%)', cuando: 'Cada mes, según el último dígito del RIF', quien: null, multa: 'Multas del Código Tributario', seguro: false },
  { pais: VE, nombre: 'Libros Diario, Mayor e Inventarios', cuando: 'Permanente', quien: SIOLE, multa: '—', seguro: true, nota: 'Siole pide llevar el de Inventario' },
  { pais: VE, nombre: 'Municipio de Los Naranjos', cuando: 'Sin verificar: falta confirmar el municipio', quien: null, multa: '—', seguro: false },
]

const iso = (a, m, d) => `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
const finDeMes = (a, m) => new Date(Date.UTC(a, m, 0)).getUTCDate()

// Lo que vence entre hoy y hoy+dias, y lo que no tiene fecha fija. Fechas nominales: no corre feriados.
export function calendario(hoy, dias = 60) {
  const hasta = new Date(Date.parse(`${hoy}T12:00:00Z`) + dias * 864e5).toISOString().slice(0, 10)
  const [a0, m0] = hoy.split('-').map(Number)
  const proximos = []
  for (const o of OBLIGACIONES) {
    const fechas = o.fecha ? [o.fecha] : []
    // Recorre los meses desde el actual hasta cubrir la ventana.
    for (let i = 0; o.dia && i <= Math.ceil(dias / 28); i++) {
      const a = a0 + Math.floor((m0 - 1 + i) / 12), m = ((m0 - 1 + i) % 12) + 1
      if (!o.meses || o.meses.includes(m)) fechas.push(iso(a, m, o.dia === 'fin' ? finDeMes(a, m) : o.dia))
    }
    for (const fecha of fechas) if (fecha >= hoy && fecha <= hasta) proximos.push({ fecha, pais: o.pais, nombre: o.nombre, quien: o.quien, multa: o.multa, seguro: o.seguro, nota: o.nota || '' })
  }
  proximos.sort((x, y) => x.fecha.localeCompare(y.fecha) || x.pais.localeCompare(y.pais))
  const sinFecha = OBLIGACIONES.filter((o) => o.cuando).map(({ pais, nombre, cuando, quien, multa, seguro, nota = '' }) => ({ pais, nombre, cuando, quien, multa, seguro, nota }))
  return { hasta, proximos, sinFecha }
}
