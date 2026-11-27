import { useState } from 'react'
import { supabase } from '../lib/supabase'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

/**
 * Login por enlace mágico: sin contraseñas que gestionar, robar o filtrar.
 *
 * `shouldCreateUser: false` es deliberado — sin eso, cualquier persona con
 * cualquier correo podría darse de alta sola y entrar al panel. Los usuarios se
 * invitan desde Supabase → Authentication → Users → Invite.
 */
export default function Login() {
  const [email, setEmail] = useState('')
  const [estado, setEstado] = useState('idle')  // idle | enviando | enviado
  const [error, setError] = useState(null)

  async function enviarEnlace(e) {
    e.preventDefault()
    const correo = email.trim().toLowerCase()
    if (!EMAIL_RE.test(correo)) return setError('Escribe un correo válido')

    setEstado('enviando')
    setError(null)
    try {
      const { error: err } = await supabase.auth.signInWithOtp({
        email: correo,
        options: {
          shouldCreateUser: false,
          emailRedirectTo: window.location.origin,
        },
      })
      if (err) throw err
      setEstado('enviado')
    } catch (err) {
      setEstado('idle')
      // Supabase responde con el mismo error para "no existe" y para otros
      // fallos de firmado; lo traducimos sin confirmar si el correo existe.
      setError(
        /signups not allowed|not found|invalid/i.test(err.message || '')
          ? 'Ese correo no tiene acceso al panel. Pide que te inviten.'
          : `No se pudo enviar el enlace: ${err.message}`
      )
    }
  }

  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center',
      justifyContent: 'center', padding: '24px', background: 'var(--bg)',
    }}>
      <div style={{
        width: '100%', maxWidth: '400px', background: 'var(--bg2)',
        border: '1px solid var(--border)', borderRadius: '12px', padding: '32px',
      }}>
        <div style={{ marginBottom: '28px' }}>
          <div style={{ fontSize: '24px', fontWeight: 800, letterSpacing: '-0.5px' }}>
            Polon<span style={{ color: 'var(--accent)' }}>IA</span>
          </div>
          <div style={{
            fontSize: '12px', color: 'var(--text3)', marginTop: '4px',
            fontFamily: 'IBM Plex Mono, monospace',
          }}>Panel de control</div>
        </div>

        {estado === 'enviado' ? (
          <div>
            <div style={{
              padding: '16px', background: 'rgba(16,185,129,0.1)',
              border: '1px solid var(--green)', borderRadius: '8px',
              color: 'var(--green)', fontSize: '14px', lineHeight: 1.6,
            }}>
              Enlace enviado a <strong>{email.trim().toLowerCase()}</strong>.
              Ábrelo desde este mismo dispositivo para entrar.
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '16px', lineHeight: 1.6 }}>
              El enlace caduca en una hora. Si no llega, revisa spam.
            </div>
            <button
              onClick={() => { setEstado('idle'); setError(null) }}
              style={{
                marginTop: '16px', padding: '10px 18px', background: 'var(--bg3)',
                border: '1px solid var(--border)', borderRadius: '8px',
                color: 'var(--text2)', cursor: 'pointer', fontSize: '13px',
              }}
            >Usar otro correo</button>
          </div>
        ) : (
          <form onSubmit={enviarEnlace}>
            <label style={{
              fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
              letterSpacing: '1px', display: 'block', marginBottom: '8px',
            }}>Correo</label>
            <input
              type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="tu@correo.com" autoComplete="email" autoFocus
              style={{
                width: '100%', padding: '12px 14px', background: 'var(--bg3)',
                border: `1px solid ${error ? 'var(--red)' : 'var(--border)'}`,
                borderRadius: '8px', color: 'var(--text)', fontSize: '14px',
                outline: 'none', boxSizing: 'border-box',
              }}
            />

            {error && (
              <div style={{ fontSize: '12px', color: 'var(--red)', marginTop: '8px', lineHeight: 1.5 }}>
                {error}
              </div>
            )}

            <button
              type="submit" disabled={estado === 'enviando'}
              style={{
                width: '100%', marginTop: '20px', padding: '12px',
                background: estado === 'enviando' ? 'var(--border)' : 'var(--accent)',
                color: '#fff', border: 'none', borderRadius: '8px',
                fontWeight: 700, fontSize: '14px',
                cursor: estado === 'enviando' ? 'not-allowed' : 'pointer',
              }}
            >
              {estado === 'enviando' ? 'Enviando…' : 'Enviar enlace de acceso'}
            </button>

            <div style={{ fontSize: '12px', color: 'var(--text3)', marginTop: '16px', lineHeight: 1.6 }}>
              Sin contraseña: te llega un enlace al correo y entras con un click.
            </div>
          </form>
        )}
      </div>
    </div>
  )
}
