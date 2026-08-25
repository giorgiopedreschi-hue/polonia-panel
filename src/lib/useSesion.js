import { useState, useEffect } from 'react'
import { supabase } from './supabase'

/**
 * Sesión activa de Supabase.
 *
 *   undefined → todavía comprobando (no decidas nada aún)
 *   null      → no hay sesión, toca login
 *   objeto    → sesión válida
 *
 * La distinción entre "comprobando" y "sin sesión" importa: sin ella el panel
 * parpadea mostrando el login medio segundo en cada recarga, aunque el usuario
 * ya estuviera dentro.
 */
export function useSesion() {
  // Si no hay cliente (configuración inválida) la respuesta ya se conoce: no
  // hay sesión posible. Resolverlo en el estado inicial evita un setState
  // síncrono dentro del efecto.
  const [sesion, setSesion] = useState(supabase ? undefined : null)

  useEffect(() => {
    if (!supabase) return
    let vivo = true

    ;(async () => {
      const { data } = await supabase.auth.getSession()
      if (vivo) setSesion(data.session ?? null)
    })()

    // Cubre el resto del ciclo de vida: la vuelta del enlace mágico, el cierre
    // de sesión, la expiración del token y los cambios en otra pestaña.
    const { data: suscripcion } = supabase.auth.onAuthStateChange((_evento, s) => {
      if (vivo) setSesion(s ?? null)
    })

    return () => {
      vivo = false
      suscripcion.subscription.unsubscribe()
    }
  }, [])

  return sesion
}
