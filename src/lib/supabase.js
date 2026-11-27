import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_ANON_KEY, erroresConfig } from './config'

/**
 * Cliente único de Supabase. Antes se creaba dentro de App con useMemo, pero
 * ahora la pantalla de login también lo necesita y debe ser el mismo objeto:
 * es quien guarda la sesión y la refresca sola.
 *
 * Si falta configuración vale null — App muestra ConfigError y nunca llega a
 * usarlo. Sin esta guarda, createClient lanzaría al importar el módulo y la
 * pantalla de error no llegaría ni a renderizarse.
 */
export const supabase = erroresConfig.length > 0
  ? null
  : createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,      // la sesión sobrevive a recargar la página
        autoRefreshToken: true,    // renueva el token antes de que caduque
        detectSessionInUrl: true,  // procesa el enlace mágico al volver del correo
      },
    })
