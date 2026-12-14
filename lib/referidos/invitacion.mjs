import { centavos, claseElegible, zonaCuenta } from './reglas.mjs'

export const TEXTO_INVITACION = 'Te invito a una clase de prueba en ALOHA. Reserva aquí'

// Solo el código público viaja en las invitaciones. El enlace de la tarjeta
// da acceso al saldo y nunca debe circular con el mensaje.
export function invitacion(base, codigo) {
  const enlace = `${base}/r/${codigo}`
  const whatsapp = `https://wa.me/?text=${encodeURIComponent(`${TEXTO_INVITACION} ${enlace}`)}`
  return { enlace, whatsapp }
}

export function bonosVigentes(config, zona, ahora = new Date()) {
  const hoy = ahora.toLocaleDateString('en-CA', { timeZone: zona })
  if (!claseElegible(config, hoy)) return []
  const bonos = []
  const dias = config.bono_clase_prueba_vence_dias
  if (config.bono_clase_prueba_cent > 0) {
    const plazo = dias == null ? 'No vence.' : dias === 0 ? 'Úsalo el mismo día de la clase.'
      : dias === 1 ? 'Úsalo a más tardar al día siguiente de la clase.' : `Vence ${dias} días después de la clase.`
    bonos.push({ monto: config.bono_clase_prueba_cent, texto: `por asistir a tu clase de prueba. ${plazo}` })
  }
  if (config.bono_referido_asiste_cent > 0) {
    bonos.push({ monto: config.bono_referido_asiste_cent, texto: 'cuando una familia nueva que invitaste asiste a su clase de prueba. No vence.' })
  }
  if (config.bono_referido_inscrito_cent > 0) {
    bonos.push({ monto: config.bono_referido_inscrito_cent, texto: 'cuando una familia nueva que invitaste se inscribe y compra el programa. No vence.' })
  }
  return bonos
}

export function textoBonosPase(miembro) {
  return bonosVigentes(miembro.config, zonaCuenta(miembro.crm_account_id))
    .map(({ monto, texto }) => `US${centavos(monto)} ${texto}`)
    .join('\n\n')
}
