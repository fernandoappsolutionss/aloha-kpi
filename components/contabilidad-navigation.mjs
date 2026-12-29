// Contabilidad es un solo módulo (decisión de Fernando, 17-dic-2026): el día a día, la curva de 13 semanas
// de la caja, la planilla de la quincena y el cierre del mes. Conservan sus rutas y se agrupan en un acceso.
export const CONTABILIDAD_HREF = '/dashboard/contabilidad'
export const CAJA_HREF = '/dashboard/caja'

const SECCIONES = [
  { label: 'Día a día', href: CONTABILIDAD_HREF, capability: 'viewContabilidad' },
  { label: 'Curva 13 · Caja', href: CAJA_HREF, capability: 'viewCaja' },
  { label: 'Planilla', href: `${CONTABILIDAD_HREF}/planilla`, capability: 'viewContabilidad' },
  { label: 'Comprobantes y cartas', href: `${CONTABILIDAD_HREF}/personal`, capability: 'viewContabilidad' },
  { label: 'SIPE e Informe 03', href: `${CONTABILIDAD_HREF}/sipe`, capability: 'viewContabilidad' },
  { label: 'Cierre mensual', href: `${CONTABILIDAD_HREF}/cierre`, capability: 'viewContabilidad' },
  { label: 'Paquete anual', href: `${CONTABILIDAD_HREF}/anual`, capability: 'viewContabilidad' },
]

export function esRutaContabilidad(path) {
  return typeof path === 'string' && [CONTABILIDAD_HREF, CAJA_HREF].some((href) => path === href || path.startsWith(`${href}/`))
}

export function seccionesContabilidad(context) {
  return SECCIONES.filter(({ capability }) => context?.capabilities?.[capability] === true)
}

// El acceso del menú: uno solo. Quien solo ve la caja (los socios) entra directo a la curva.
export function accesoContabilidad(access) {
  if (access?.canViewContabilidad) return [{ label: 'Contabilidad', icon: 'sheet', href: CONTABILIDAD_HREF }]
  return access?.canViewCaja ? [{ label: 'Curva 13 · Caja', icon: 'sheet', href: CAJA_HREF }] : []
}
