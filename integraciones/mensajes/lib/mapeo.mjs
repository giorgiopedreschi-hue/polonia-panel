// Lógica de la integración WhatsApp ↔ panel de Mensajes de Xioon.
//
// Vive aquí, probada, y de aquí se incrusta en los nodos Code de los workflows
// de n8n (ver construir.mjs). Así el código que corre en producción es
// exactamente el que pasan las pruebas, en vez de una copia que se desvía.
//
// Son funciones puras: ni red ni estado. Lo que toca la red son los nodos
// HTTP Request del workflow.

/** Compara dos secretos sin delatar en cuánto tiempo falla. */
export function tokenValido(recibido, esperado) {
  if (typeof recibido !== 'string' || typeof esperado !== 'string') return false
  if (esperado.length === 0) return false
  if (recibido.length !== esperado.length) return false
  let dif = 0
  for (let i = 0; i < recibido.length; i++) {
    dif |= recibido.charCodeAt(i) ^ esperado.charCodeAt(i)
  }
  return dif === 0
}

/** Saca el token de una cabecera `Authorization: Bearer xxx`. */
export function leerBearer(cabeceras) {
  const h = cabeceras || {}
  // Las cabeceras llegan en minúsculas por HTTP/2, pero no siempre.
  const bruto = h.authorization || h.Authorization || ''
  const m = /^Bearer\s+(.+)$/i.exec(String(bruto).trim())
  return m ? m[1].trim() : ''
}

/**
 * WhatsApp quiere el número en E.164 sin el `+` y sin separadores.
 * "+51 999 888 777" → "51999888777"
 */
export function normalizarTelefono(valor) {
  const digitos = String(valor ?? '').replace(/\D/g, '')
  return digitos
}

const TEL_RE = /^[1-9]\d{7,14}$/

/**
 * Valida una petición a POST /enviar.
 * Devuelve { ok: true, to, text } o { ok: false, estado, error }.
 *
 * Los códigos importan: 401 manda al panel de Xioon a revisar su token,
 * 400 a revisar su payload. Un 500 genérico los dejaría adivinando.
 */
export function validarEnvio({ cabeceras, cuerpo, tokenEsperado }) {
  if (!tokenValido(leerBearer(cabeceras), tokenEsperado)) {
    return { ok: false, estado: 401, error: 'Token inválido o ausente' }
  }

  const c = cuerpo && typeof cuerpo === 'object' ? cuerpo : {}
  const to = normalizarTelefono(c.to)
  if (!to) return { ok: false, estado: 400, error: 'Falta el campo "to"' }
  if (!TEL_RE.test(to)) {
    return { ok: false, estado: 400, error: `Teléfono inválido: "${c.to}". Usa E.164 sin +, ej: 51999888777` }
  }

  const text = typeof c.text === 'string' ? c.text.trim() : ''
  if (!text) return { ok: false, estado: 400, error: 'Falta el campo "text"' }
  // Límite de un mensaje de texto de la Cloud API.
  if (text.length > 4096) {
    return { ok: false, estado: 400, error: `El texto excede 4096 caracteres (${text.length})` }
  }

  return { ok: true, to, text }
}

/** Cuerpo que espera la WhatsApp Cloud API para un mensaje de texto. */
export function cuerpoCloudApi(to, text) {
  return {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'text',
    text: { preview_url: false, body: text },
  }
}

/**
 * Traduce la respuesta de la Cloud API al contrato que pidió Xioon:
 * {"ok":true,"id":...} o un error claro.
 */
export function respuestaEnvio(respuestaApi) {
  const r = respuestaApi && typeof respuestaApi === 'object' ? respuestaApi : {}
  const id = r.messages?.[0]?.id
  if (id) return { estado: 200, cuerpo: { ok: true, id } }

  // La Cloud API contesta 200 con `error` en algunos fallos, así que no basta
  // mirar el código HTTP.
  const err = r.error
  if (err) {
    return {
      estado: 502,
      cuerpo: {
        ok: false,
        error: err.message || 'La Cloud API rechazó el envío',
        codigo: err.code ?? null,
        detalle: err.error_data?.details ?? null,
      },
    }
  }
  return { estado: 502, cuerpo: { ok: false, error: 'La Cloud API no devolvió id de mensaje' } }
}

// ── Entrantes ────────────────────────────────────────────────────────────────

/**
 * Extrae los mensajes de texto de un webhook de la WhatsApp Cloud API.
 *
 * El webhook también entrega acuses de entrega (`statuses`) sin ningún mensaje,
 * y mensajes que no son de texto (imagen, audio, ubicación). Ninguno de los dos
 * debe reenviarse al panel como si fuera un mensaje escrito: devolvemos [].
 *
 * @param {object} payload   el body del webhook
 * @param {string} soloDeNumero  phone_number_id del cliente; '' acepta todos
 * @returns {Array<{canal,tel,texto,nombre}>}
 */
export function extraerEntrantes(payload, soloDeNumero = '') {
  const salida = []
  const entries = Array.isArray(payload?.entry) ? payload.entry : []

  for (const entry of entries) {
    const changes = Array.isArray(entry?.changes) ? entry.changes : []
    for (const change of changes) {
      if (change?.field && change.field !== 'messages') continue
      const value = change?.value
      if (!value) continue

      // Filtro por número de negocio: así solo se reenvía lo de Grupo Xioon y
      // no la conversación de otros clientes de Polonia.
      const numeroNegocio = String(value.metadata?.phone_number_id ?? '')
      if (soloDeNumero && numeroNegocio !== String(soloDeNumero)) continue

      const mensajes = Array.isArray(value.messages) ? value.messages : []
      const contactos = Array.isArray(value.contacts) ? value.contacts : []

      for (const m of mensajes) {
        // Solo texto. Un 'image' o 'audio' no tiene cuerpo que mandar.
        if (m?.type !== 'text') continue
        const texto = m.text?.body
        if (typeof texto !== 'string' || !texto.trim()) continue

        const tel = normalizarTelefono(m.from)
        if (!tel) continue

        const contacto = contactos.find((c) => normalizarTelefono(c?.wa_id) === tel) || contactos[0]
        salida.push({
          canal: 'whatsapp',
          tel,
          texto,
          nombre: contacto?.profile?.name || '',
        })
      }
    }
  }

  return salida
}
