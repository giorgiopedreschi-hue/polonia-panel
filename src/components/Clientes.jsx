import { useState, useEffect, useCallback, useRef } from 'react'

const Card = ({ children, style = {} }) => (
  <div style={{
    background: 'var(--bg2)', border: '1px solid var(--border)',
    borderRadius: '12px', padding: '24px', ...style,
  }}>{children}</div>
)

const Input = ({ label, value, onChange, placeholder, type = 'text', error }) => (
  <div style={{ marginBottom: '16px' }}>
    <label style={{
      fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
      letterSpacing: '1px', display: 'block', marginBottom: '6px',
    }}>{label}</label>
    <input
      type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
      style={{
        width: '100%', padding: '10px 14px', background: 'var(--bg3)',
        border: `1px solid ${error ? 'var(--red)' : 'var(--border)'}`, borderRadius: '8px',
        color: 'var(--text)', fontSize: '14px', outline: 'none', boxSizing: 'border-box',
      }}
    />
    {error && <div style={{ fontSize: '11px', color: 'var(--red)', marginTop: '4px' }}>{error}</div>}
  </div>
)

const FORM_VACIO = {
  nombre: '', descripcion: '', phone_number_id: '', whatsapp_number: '', activo: true,
}

/** Un número de WhatsApp en formato internacional: + y 8-15 dígitos. */
const WHATSAPP_RE = /^\+?[1-9]\d{7,14}$/
/** El Phone Number ID de Meta es numérico. */
const PHONE_ID_RE = /^\d{5,25}$/

function validar(form) {
  const errores = {}
  if (!form.nombre.trim()) errores.nombre = 'El nombre es requerido'
  const wa = form.whatsapp_number.replace(/[\s()-]/g, '')
  if (wa && !WHATSAPP_RE.test(wa)) {
    errores.whatsapp_number = 'Formato inválido. Ej: +5215512345678'
  }
  if (form.phone_number_id.trim() && !PHONE_ID_RE.test(form.phone_number_id.trim())) {
    errores.phone_number_id = 'Debe ser solo números (el ID que da Meta)'
  }
  return errores
}

export default function Clientes({ supabase }) {
  const [clientes, setClientes] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState(null)
  const [errorCarga, setErrorCarga] = useState(null)
  const [errores, setErrores] = useState({})
  const [form, setForm] = useState(FORM_VACIO)

  // Un solo temporizador para el mensaje: antes cada camino ponía el suyo (o
  // ninguno) y los errores se quedaban pegados en pantalla para siempre.
  const msgTimer = useRef(null)
  const mostrarMsg = useCallback((tipo, texto, ms = 4000) => {
    clearTimeout(msgTimer.current)
    setMsg({ tipo, texto })
    msgTimer.current = setTimeout(() => setMsg(null), ms)
  }, [])
  useEffect(() => () => clearTimeout(msgTimer.current), [])

  // Recargar es bumpear esta versión: el efecto es el único dueño de la lectura,
  // así no hay dos caminos distintos escribiendo el mismo estado.
  const [version, setVersion] = useState(0)
  const recargar = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    let vivo = true
    ;(async () => {
      setLoading(true)
      // El `error` de Supabase se descartaba. Si la query fallaba, la lista
      // quedaba vacía y la UI decía "Sin clientes aún — agrega el primero",
      // invitando a crear duplicados de registros que sí existen.
      const { data, error } = await supabase
        .from('clientes').select('*').order('created_at', { ascending: false })
      if (!vivo) return
      if (error) {
        setErrorCarga(error.message)
      } else {
        setErrorCarga(null)
        setClientes(data || [])
      }
      setLoading(false)
    })()
    return () => { vivo = false }
  }, [supabase, version])

  async function guardarCliente() {
    const problemas = validar(form)
    setErrores(problemas)
    if (Object.keys(problemas).length > 0) {
      return mostrarMsg('error', 'Revisa los campos marcados')
    }

    setSaving(true)
    const { error } = await supabase.from('clientes').insert({
      nombre: form.nombre.trim(),
      descripcion: form.descripcion.trim(),
      phone_number_id: form.phone_number_id.trim() || null,
      whatsapp_number: form.whatsapp_number.replace(/[\s()-]/g, '') || null,
      activo: form.activo,
      // TODO: quitar en cuanto la columna tenga DEFAULT now() en Postgres.
      // Ponerlo desde el navegador la deja a merced del reloj del usuario.
      created_at: new Date().toISOString(),
    })
    setSaving(false)

    if (error) return mostrarMsg('error', error.message)

    mostrarMsg('ok', 'Cliente creado ✓')
    setForm(FORM_VACIO)
    setErrores({})
    setShowForm(false)
    recargar()
  }

  async function toggleActivo(id, activo) {
    const { error } = await supabase.from('clientes').update({ activo: !activo }).eq('id', id)
    if (error) return mostrarMsg('error', `No se pudo actualizar: ${error.message}`)
    recargar()
  }

  const campo = (key) => (v) => {
    setForm((f) => ({ ...f, [key]: v }))
    if (errores[key]) setErrores((e) => ({ ...e, [key]: undefined }))
  }

  return (
    <div className="animate-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '32px', gap: '16px' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '-0.5px' }}>Clientes</h1>
          <p style={{ color: 'var(--text2)', marginTop: '4px', fontSize: '14px' }}>
            {loading ? 'Cargando…' : errorCarga ? 'No se pudo cargar la lista' : `${clientes.length} clientes registrados`}
          </p>
        </div>
        <button onClick={() => setShowForm(!showForm)} style={{
          padding: '10px 20px', background: 'var(--accent)', color: 'white', border: 'none',
          borderRadius: '8px', cursor: 'pointer', fontSize: '14px', fontWeight: 700, whiteSpace: 'nowrap',
        }}>
          {showForm ? '✕ Cancelar' : '+ Nuevo Cliente'}
        </button>
      </div>

      {errorCarga && (
        <Card style={{ borderColor: 'var(--red)', background: 'rgba(239,68,68,0.08)', marginBottom: '16px' }}>
          <div style={{ color: 'var(--red)', fontSize: '14px', marginBottom: '8px' }}>
            No se pudo leer la lista de clientes: {errorCarga}
          </div>
          <button onClick={recargar} style={{
            padding: '8px 16px', background: 'var(--bg3)', border: '1px solid var(--border)',
            borderRadius: '6px', color: 'var(--text2)', cursor: 'pointer', fontSize: '13px',
          }}>Reintentar</button>
        </Card>
      )}

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px', marginBottom: '16px',
          background: msg.tipo === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)'}`,
          color: msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)', fontSize: '14px',
        }}>{msg.texto}</div>
      )}

      {showForm && (
        <Card style={{ marginBottom: '24px', borderColor: 'var(--accent)' }}>
          <div style={{
            fontSize: '13px', color: 'var(--accent)', fontWeight: 700, marginBottom: '20px',
            textTransform: 'uppercase', letterSpacing: '1px',
          }}>Nuevo Cliente</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0 24px' }}>
            <Input label="Nombre del negocio *" value={form.nombre} onChange={campo('nombre')}
              placeholder="Ej: Clínica Dental Agustín" error={errores.nombre} />
            <Input label="WhatsApp Number" value={form.whatsapp_number} onChange={campo('whatsapp_number')}
              placeholder="+5215512345678" error={errores.whatsapp_number} />
            <Input label="Phone Number ID (Meta)" value={form.phone_number_id} onChange={campo('phone_number_id')}
              placeholder="123456789" error={errores.phone_number_id} />
            <Input label="Descripción" value={form.descripcion} onChange={campo('descripcion')}
              placeholder="Agencia de marketing…" />
          </div>
          <button onClick={guardarCliente} disabled={saving} style={{
            padding: '12px 28px', background: saving ? 'var(--bg3)' : 'var(--accent)',
            color: 'white', border: 'none', borderRadius: '8px',
            cursor: saving ? 'not-allowed' : 'pointer', fontSize: '14px', fontWeight: 700, marginTop: '8px',
          }}>
            {saving ? 'Guardando…' : 'Guardar Cliente'}
          </button>
        </Card>
      )}

      {loading ? (
        <div style={{ color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px' }}>Cargando…</div>
      ) : clientes.length === 0 && !errorCarga ? (
        <Card>
          <div style={{
            textAlign: 'center', padding: '40px', color: 'var(--text3)',
            fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px',
          }}>Sin clientes aún — agrega el primero</div>
        </Card>
      ) : (
        <div style={{ display: 'grid', gap: '12px' }}>
          {clientes.map((c) => (
            <Card key={c.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              gap: '16px', flexWrap: 'wrap',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
                <div style={{
                  width: '40px', height: '40px', borderRadius: '10px', flexShrink: 0,
                  background: 'rgba(249,115,22,0.15)', display: 'flex',
                  alignItems: 'center', justifyContent: 'center', fontSize: '18px', color: 'var(--accent)',
                }}>◉</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{c.nombre}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text2)', marginTop: '2px' }}>
                    {c.descripcion || 'Sin descripción'}
                  </div>
                  {c.phone_number_id && (
                    <div style={{
                      fontSize: '11px', color: 'var(--text3)',
                      fontFamily: 'IBM Plex Mono, monospace', marginTop: '2px',
                    }}>ID: {c.phone_number_id}</div>
                  )}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div style={{
                  padding: '4px 12px', borderRadius: '20px', fontSize: '11px',
                  fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700,
                  background: c.activo ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                  color: c.activo ? 'var(--green)' : 'var(--red)',
                }}>{c.activo ? 'ACTIVO' : 'INACTIVO'}</div>
                <button onClick={() => toggleActivo(c.id, c.activo)} style={{
                  padding: '6px 14px', background: 'var(--bg3)', border: '1px solid var(--border)',
                  borderRadius: '6px', color: 'var(--text2)', cursor: 'pointer', fontSize: '12px',
                }}>{c.activo ? 'Desactivar' : 'Activar'}</button>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}
