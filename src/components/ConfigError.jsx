/**
 * Pantalla de arranque cuando falta configuración. Antes las credenciales
 * estaban escritas en el código, así que el panel siempre "arrancaba" — ahora
 * que vienen de .env hay que decir claramente qué falta en lugar de dejar que
 * cada consulta falle por su cuenta.
 */
export default function ConfigError({ errores }) {
  return (
    <div style={{
      minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center',
      padding: '24px', background: 'var(--bg)',
    }}>
      <div style={{
        maxWidth: '640px', width: '100%', background: 'var(--bg2)',
        border: '1px solid var(--red)', borderRadius: '12px', padding: '32px',
      }}>
        <div style={{ fontSize: '20px', fontWeight: 800, marginBottom: '8px' }}>
          Falta configuración
        </div>
        <div style={{ fontSize: '14px', color: 'var(--text2)', marginBottom: '20px', lineHeight: 1.6 }}>
          El panel no puede arrancar hasta que estas variables estén definidas.
          Copia <code style={{ color: 'var(--accent)' }}>.env.example</code> a{' '}
          <code style={{ color: 'var(--accent)' }}>.env</code>, complétalo y reinicia el servidor.
        </div>

        <ul style={{ listStyle: 'none', padding: 0, margin: '0 0 24px' }}>
          {errores.map((e) => (
            <li key={e} style={{
              padding: '12px 14px', marginBottom: '8px', background: 'rgba(239,68,68,0.08)',
              border: '1px solid rgba(239,68,68,0.3)', borderRadius: '8px',
              fontSize: '13px', color: 'var(--text)', lineHeight: 1.5,
            }}>{e}</li>
          ))}
        </ul>

        <div style={{
          background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: '8px',
          padding: '16px', fontSize: '12px', color: 'var(--text2)', lineHeight: 1.7,
        }}>
          <strong style={{ color: 'var(--text)' }}>Sobre la key de Supabase:</strong> usa la{' '}
          <code style={{ color: 'var(--accent)' }}>anon</code>, nunca la{' '}
          <code style={{ color: 'var(--accent)' }}>service_role</code>. Todo lo que empiece por{' '}
          <code>VITE_</code> se compila dentro del bundle y es visible para cualquiera que abra
          el panel. La key anon solo es segura con RLS activado en las tablas.
        </div>
      </div>
    </div>
  )
}
