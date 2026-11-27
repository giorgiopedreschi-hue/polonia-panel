import { useState, useEffect, useRef, useCallback } from 'react'
import { API_BASE } from '../lib/config'
import { postJSON } from '../lib/api'

const Card = ({ children, style = {} }) => (
  <div style={{
    background: 'var(--bg2)', border: '1px solid var(--border)',
    borderRadius: '12px', padding: '24px', ...style,
  }}>{children}</div>
)

const MODELOS = [
  { id: 'groq',   label: 'Groq llama-3.3-70b',   desc: 'Gratis · Ultra rápido · Recomendado', color: 'var(--green)',  rgb: '16,185,129' },
  { id: 'kimi',   label: 'Kimi moonshot-v1-8k',  desc: 'Barato · Buen contexto · Fallback 1', color: 'var(--blue)',   rgb: '59,130,246' },
  { id: 'claude', label: 'Claude Haiku',         desc: 'Premium · Límite 20/día · Último recurso', color: 'var(--accent)', rgb: '249,115,22' },
]

const PROMPT_POR_DEFECTO =
  'Eres Sierra, agente de ventas amable y profesional. Responde en español, máximo 3 oraciones.'

/** Un teléfono de prueba por sesión evita que todos los tests compartan hilo. */
const telefonoAleatorio = () => `5199${Math.floor(1000000 + Math.random() * 8999999)}`

export default function Agente({ sistemaStatus, setSistemaStatus }) {
  const [modeloActivo, setModeloActivo] = useState('groq')
  const [cambiando, setCambiando] = useState(null)   // id del modelo en curso, o null
  const [msg, setMsg] = useState(null)
  const [testMsg, setTestMsg] = useState('')
  const [telefono, setTelefono] = useState(telefonoAleatorio)
  const [testResp, setTestResp] = useState(null)
  const [testando, setTestando] = useState(false)
  const [prompt, setPrompt] = useState(PROMPT_POR_DEFECTO)
  const [guardandoPrompt, setGuardandoPrompt] = useState(false)

  const msgTimer = useRef(null)
  const mostrarMsg = useCallback((tipo, texto, ms = 4000) => {
    clearTimeout(msgTimer.current)
    setMsg({ tipo, texto })
    msgTimer.current = setTimeout(() => setMsg(null), ms)
  }, [])
  useEffect(() => () => clearTimeout(msgTimer.current), [])

  useEffect(() => {
    if (sistemaStatus?.modelo_activo) setModeloActivo(sistemaStatus.modelo_activo)
  }, [sistemaStatus])

  async function cambiarModelo(modelo) {
    if (cambiando) return
    setCambiando(modelo)
    try {
      const d = await postJSON(`${API_BASE}/modelo`, { modelo })
      setModeloActivo(modelo)
      setSistemaStatus?.((prev) => ({ ...(prev || {}), modelo_activo: modelo }))
      mostrarMsg('ok', d.mensaje || `Modelo cambiado a ${modelo.toUpperCase()}`)
    } catch (e) {
      mostrarMsg('error', `No se pudo cambiar el modelo: ${e.message}`)
    } finally {
      setCambiando(null)
    }
  }

  async function guardarPrompt() {
    if (!prompt.trim()) return mostrarMsg('error', 'El prompt no puede estar vacío')
    setGuardandoPrompt(true)
    try {
      // Antes este botón solo hacía `await sleep(800)` y decía "Prompt guardado".
      // No enviaba nada: el prompt nunca salía del navegador. Ahora se manda de
      // verdad y, si el endpoint no existe, se ve el error en vez de un éxito falso.
      await postJSON(`${API_BASE}/prompt`, { prompt: prompt.trim() })
      mostrarMsg('ok', 'Prompt guardado en el servidor ✓')
    } catch (e) {
      mostrarMsg('error', `No se pudo guardar el prompt: ${e.message}`)
    } finally {
      setGuardandoPrompt(false)
    }
  }

  async function testearAgente() {
    if (!testMsg.trim() || testando) return
    setTestando(true)
    setTestResp(null)
    try {
      const d = await postJSON(`${API_BASE}/test`, { mensaje: testMsg.trim(), telefono })
      setTestResp(d)
    } catch (e) {
      setTestResp({ error: e.message })
    } finally {
      setTestando(false)
    }
  }

  return (
    <div className="animate-in">
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '-0.5px' }}>Agente IA</h1>
        <p style={{ color: 'var(--text2)', marginTop: '4px', fontSize: '14px' }}>
          Configura Sierra — modelo, comportamiento y pruebas
        </p>
      </div>

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px', marginBottom: '16px',
          background: msg.tipo === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)'}`,
          color: msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)', fontSize: '14px',
        }}>{msg.texto}</div>
      )}

      <Card style={{ marginBottom: '24px' }}>
        <div style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', marginBottom: '20px',
        }}>Modelo Activo</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
          {MODELOS.map((m) => {
            const activo = modeloActivo === m.id
            return (
              <button key={m.id} onClick={() => cambiarModelo(m.id)} disabled={Boolean(cambiando)} style={{
                padding: '16px', borderRadius: '10px', border: '2px solid',
                borderColor: activo ? m.color : 'var(--border)',
                // El color de fondo se deriva del mismo dato que el borde en vez
                // de repetir el rgb() a mano en un ternario por modelo.
                background: activo ? `rgba(${m.rgb},0.1)` : 'var(--bg3)',
                cursor: cambiando ? 'not-allowed' : 'pointer', textAlign: 'left',
                transition: 'all 0.2s', opacity: cambiando && cambiando !== m.id ? 0.5 : 1,
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                  <div style={{ fontSize: '13px', fontWeight: 700, color: activo ? m.color : 'var(--text)' }}>
                    {m.id.toUpperCase()}
                  </div>
                  {cambiando === m.id
                    ? <span style={{ fontSize: '11px', color: 'var(--text3)' }}>cambiando…</span>
                    : activo && <div style={{
                        width: '8px', height: '8px', borderRadius: '50%',
                        background: m.color, animation: 'pulse-dot 2s infinite',
                      }} />}
                </div>
                <div style={{ fontSize: '12px', color: 'var(--text2)', fontFamily: 'IBM Plex Mono, monospace', lineHeight: 1.4 }}>
                  {m.desc}
                </div>
              </button>
            )
          })}
        </div>
        {sistemaStatus && (
          <div style={{
            marginTop: '16px', padding: '12px', background: 'var(--bg3)', borderRadius: '8px',
            display: 'flex', gap: '24px', flexWrap: 'wrap',
          }}>
            <div style={{ fontSize: '12px', fontFamily: 'IBM Plex Mono, monospace' }}>
              <span style={{ color: 'var(--text3)' }}>Claude hoy: </span>
              <span style={{ color: 'var(--accent)' }}>
                {sistemaStatus.claude_calls_hoy ?? 0}/{sistemaStatus.claude_limite ?? 20}
              </span>
            </div>
            <div style={{ fontSize: '12px', fontFamily: 'IBM Plex Mono, monospace' }}>
              <span style={{ color: 'var(--text3)' }}>Status: </span>
              <span style={{ color: sistemaStatus.status === 'ok' ? 'var(--green)' : 'var(--red)' }}>
                {sistemaStatus.status === 'ok' ? 'ONLINE' : 'OFFLINE'}
              </span>
            </div>
          </div>
        )}
      </Card>

      <Card style={{ marginBottom: '24px' }}>
        <div style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', marginBottom: '16px',
        }}>Prompt del Sistema</div>
        <textarea
          value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={4}
          style={{
            width: '100%', padding: '12px 14px', background: 'var(--bg3)',
            border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text)',
            fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace', outline: 'none',
            resize: 'vertical', lineHeight: 1.6, boxSizing: 'border-box',
          }}
        />
        <button onClick={guardarPrompt} disabled={guardandoPrompt} style={{
          marginTop: '12px', padding: '10px 20px', background: 'var(--bg3)',
          border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text2)',
          cursor: guardandoPrompt ? 'not-allowed' : 'pointer', fontSize: '13px',
        }}>
          {guardandoPrompt ? 'Guardando…' : 'Guardar Prompt'}
        </button>
      </Card>

      <Card>
        <div style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', marginBottom: '16px',
        }}>Probar Agente</div>

        <div style={{ marginBottom: '12px' }}>
          <label style={{ fontSize: '11px', color: 'var(--text3)', display: 'block', marginBottom: '6px' }}>
            Teléfono de prueba
          </label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <input
              value={telefono} onChange={(e) => setTelefono(e.target.value)}
              style={{
                width: '200px', padding: '8px 12px', background: 'var(--bg3)',
                border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text)',
                fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace', outline: 'none',
              }}
            />
            <button onClick={() => setTelefono(telefonoAleatorio())} style={{
              padding: '8px 14px', background: 'var(--bg3)', border: '1px solid var(--border)',
              borderRadius: '8px', color: 'var(--text2)', cursor: 'pointer', fontSize: '12px',
            }}>Nuevo hilo</button>
          </div>
          <div style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '6px' }}>
            El agente guarda historial por teléfono. Cambia el número para probar desde cero.
          </div>
        </div>

        <div style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
          <input
            value={testMsg} onChange={(e) => setTestMsg(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && testearAgente()}
            placeholder="Escribe un mensaje de prueba…"
            style={{
              flex: 1, padding: '10px 14px', background: 'var(--bg3)',
              border: '1px solid var(--border)', borderRadius: '8px', color: 'var(--text)',
              fontSize: '14px', outline: 'none', minWidth: 0,
            }}
          />
          <button onClick={testearAgente} disabled={testando || !testMsg.trim()} style={{
            padding: '10px 20px', background: 'var(--accent)', color: 'white', border: 'none',
            borderRadius: '8px', cursor: testando || !testMsg.trim() ? 'not-allowed' : 'pointer',
            fontSize: '14px', fontWeight: 700, whiteSpace: 'nowrap',
            opacity: testando || !testMsg.trim() ? 0.6 : 1,
          }}>
            {testando ? 'Enviando…' : 'Enviar ▶'}
          </button>
        </div>

        {testResp && (
          <div style={{
            padding: '16px', background: 'var(--bg3)', borderRadius: '8px',
            border: `1px solid ${testResp.error ? 'var(--red)' : 'var(--border)'}`,
          }}>
            {testResp.error ? (
              <div style={{ color: 'var(--red)', fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace' }}>
                Error: {testResp.error}
              </div>
            ) : (
              <>
                <div style={{
                  fontSize: '11px', color: 'var(--text3)', marginBottom: '8px',
                  fontFamily: 'IBM Plex Mono, monospace',
                }}>
                  RESPUESTA
                  {testResp.modelo ? ` · ${String(testResp.modelo).toUpperCase()}` : ''}
                  {Number.isFinite(testResp.score) ? ` · Score: ${testResp.score}/100` : ''}
                </div>
                <div style={{ fontSize: '14px', lineHeight: 1.6 }}>
                  {testResp.respuesta ?? <span style={{ color: 'var(--text3)' }}>El servidor no devolvió respuesta.</span>}
                </div>
              </>
            )}
          </div>
        )}
      </Card>
    </div>
  )
}
