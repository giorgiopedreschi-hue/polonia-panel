// Cliente HTTP con timeout, cancelación y validación de respuesta.
//
// Los componentes hacían `fetch(url).then(r => r.json())` sin timeout, sin
// revisar el status y asumiendo la forma del JSON. Un backend que respondiera
// `{error: "..."}` con status 200, o un endpoint colgado, tumbaban la pestaña
// entera. Todo pasa ahora por aquí.

export class ApiError extends Error {
  constructor(mensaje, { status = 0, url = '', causa = null } = {}) {
    super(mensaje)
    this.name = 'ApiError'
    this.status = status
    this.url = url
    this.causa = causa
  }
}

const TIMEOUT_MS = 20000

/** true si el error viene de una cancelación deliberada (cambio de filtro, unmount). */
export const fueCancelado = (e) => e?.name === 'AbortError'

async function request(url, { method = 'GET', body, signal, headers, timeoutMs = TIMEOUT_MS } = {}) {
  // Un timeout propio además del signal del llamador: sin esto una petición
  // colgada se queda viva para siempre y el spinner nunca se apaga.
  const control = new AbortController()
  const temporizador = setTimeout(() => control.abort(), timeoutMs)
  const cancelarExterno = () => control.abort()
  signal?.addEventListener('abort', cancelarExterno)

  let respuesta
  try {
    respuesta = await fetch(url, {
      method,
      signal: control.signal,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...headers },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (e) {
    // Si el llamador canceló, propagamos el AbortError tal cual para que el
    // componente lo ignore en vez de pintarlo como un fallo real.
    if (signal?.aborted) throw e
    if (e?.name === 'AbortError') {
      throw new ApiError(`La petición superó ${Math.round(timeoutMs / 1000)}s sin responder`, { url, causa: e })
    }
    throw new ApiError('No se pudo conectar con el servidor', { url, causa: e })
  } finally {
    clearTimeout(temporizador)
    signal?.removeEventListener('abort', cancelarExterno)
  }

  const texto = await respuesta.text()
  let datos = null
  if (texto) {
    try {
      datos = JSON.parse(texto)
    } catch {
      throw new ApiError(
        `El servidor respondió algo que no es JSON (${respuesta.status})`,
        { status: respuesta.status, url }
      )
    }
  }

  if (!respuesta.ok) {
    throw new ApiError(datos?.error || datos?.message || `Error ${respuesta.status}`, {
      status: respuesta.status,
      url,
    })
  }

  // Varios endpoints devuelven 200 con `{ok:false, error}` o `{error}`.
  // Sin esto el error se trataba como éxito y llegaba `undefined` a la UI.
  if (datos && typeof datos === 'object' && datos.ok === false) {
    throw new ApiError(datos.error || 'El servidor rechazó la operación', {
      status: respuesta.status,
      url,
    })
  }

  return datos ?? {}
}

export const getJSON = (url, opciones) => request(url, opciones)
export const postJSON = (url, body, opciones) => request(url, { ...opciones, method: 'POST', body })
export const patchJSON = (url, body, opciones) => request(url, { ...opciones, method: 'PATCH', body })

/** Lee un array de una respuesta sin asumir que el campo existe. */
export const comoArray = (valor) => (Array.isArray(valor) ? valor : [])

/** Lee un objeto-diccionario sin reventar en `Object.entries(undefined)`. */
export const comoObjeto = (valor) =>
  valor && typeof valor === 'object' && !Array.isArray(valor) ? valor : {}

/** Porcentaje seguro: evita `Infinity%` y `NaN%` cuando el total es 0 o falta. */
export function porcentaje(parte, total) {
  if (!Number.isFinite(parte) || !Number.isFinite(total) || total <= 0) return 0
  return Math.max(0, Math.min(100, Math.round((parte / total) * 100)))
}
