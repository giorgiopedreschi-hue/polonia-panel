// Configuración centralizada. Todo lo que antes estaba hardcodeado en los
// componentes vive aquí y se alimenta de variables de entorno (.env).
//
// IMPORTANTE: todas las variables VITE_* se compilan dentro del bundle y son
// visibles para cualquiera que abra el panel. Aquí SOLO deben ir valores
// públicos. Nunca una service_role key, un bot token ni un secreto de Meta.

const env = import.meta.env

const read = (name) => {
  const v = env[name]
  return typeof v === 'string' && v.trim() ? v.trim() : ''
}

export const SUPABASE_URL = read('VITE_SUPABASE_URL')
export const SUPABASE_ANON_KEY = read('VITE_SUPABASE_ANON_KEY')
export const API_BASE = read('VITE_API_BASE')
export const N8N_BASE = read('VITE_N8N_BASE')

/** Fase activa del producto: 1 = solo creativos/Meta, 2 = incluye WhatsApp. */
export const FASE = read('VITE_FASE') === '2' ? 2 : 1

/** Una key de Supabase con rol service_role nunca debe llegar al navegador. */
function esServiceRole(jwt) {
  try {
    const payload = JSON.parse(atob(jwt.split('.')[1]))
    return payload?.role === 'service_role'
  } catch {
    return false
  }
}

/** Problemas de configuración que impiden operar. Se muestran en pantalla. */
export const erroresConfig = (() => {
  const errores = []
  if (!SUPABASE_URL) errores.push('Falta VITE_SUPABASE_URL')
  if (!SUPABASE_ANON_KEY) {
    errores.push('Falta VITE_SUPABASE_ANON_KEY')
  } else if (esServiceRole(SUPABASE_ANON_KEY)) {
    errores.push(
      'VITE_SUPABASE_ANON_KEY contiene una key service_role. Esa key ignora ' +
      'las políticas RLS y queda expuesta en el navegador. Usa la key anon.'
    )
  }
  if (!API_BASE) errores.push('Falta VITE_API_BASE')
  return errores
})()

/**
 * n8n se configura aparte: el tab Flujos es opcional y no debe bloquear el
 * resto del panel. Si la página va por HTTPS y n8n por HTTP, el navegador
 * bloquea las llamadas (mixed content) — lo detectamos para avisar en la UI
 * en vez de fallar en silencio.
 */
export const n8nEstado = (() => {
  if (!N8N_BASE) return { ok: false, motivo: 'VITE_N8N_BASE no está configurada' }
  const paginaSegura = typeof window !== 'undefined' && window.location.protocol === 'https:'
  if (paginaSegura && N8N_BASE.startsWith('http://')) {
    return {
      ok: false,
      motivo:
        'VITE_N8N_BASE usa http:// pero el panel se sirve por https://. ' +
        'El navegador bloqueará las llamadas (mixed content). Sirve n8n por HTTPS.',
    }
  }
  return { ok: true, motivo: '' }
})()
