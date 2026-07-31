import { useState, useEffect } from 'react'
import { API_BASE } from '../lib/config'
import { getJSON, comoArray, comoObjeto, porcentaje, fueCancelado } from '../lib/api'
import { colorScore } from '../lib/scoring'

const PERIODOS = ['7', '14', '30', '90']

const Card = ({ children, style = {} }) => (
  <div style={{
    background: 'var(--bg2)', border: '1px solid var(--border)',
    borderRadius: '12px', padding: '20px', ...style,
  }}>{children}</div>
)

/** Muestra un número solo si existe; si no, un guion en vez de "undefined". */
const valor = (v, sufijo = '') => (Number.isFinite(v) ? `${v}${sufijo}` : '—')

export default function Analytics() {
  const [clientes, setClientes] = useState([])
  const [clienteId, setClienteId] = useState('')
  const [periodo, setPeriodo] = useState('30')
  const [data, setData] = useState(null)
  const [mensajes, setMensajes] = useState([])
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    const control = new AbortController()
    getJSON(`${API_BASE}/clientes`, { signal: control.signal })
      .then((d) => {
        const lista = comoArray(d.clientes)
        setClientes(lista)
        if (lista.length > 0) setClienteId((actual) => actual || lista[0].id)
      })
      .catch((e) => { if (!fueCancelado(e)) setError(`No se pudieron cargar los clientes: ${e.message}`) })
    return () => control.abort()
  }, [])

  useEffect(() => {
    if (!clienteId) return
    // El AbortController cancela la petición anterior al cambiar de filtro. Sin
    // esto, clicar 7d → 30d → 90d rápido dejaba ganar a la respuesta que llegara
    // última, no a la última pedida.
    const control = new AbortController()

    ;(async () => {
      setCargando(true)
      setError(null)
      try {
        const [analytics, msgs] = await Promise.all([
          getJSON(`${API_BASE}/analytics/${clienteId}?periodo=${periodo}`, { signal: control.signal }),
          getJSON(`${API_BASE}/analytics/${clienteId}/mensajes?limite=10`, { signal: control.signal })
            .catch(() => ({ mensajes: [] })),   // los mensajes son secundarios
        ])
        if (control.signal.aborted) return
        setData(analytics)
        setMensajes(comoArray(msgs.mensajes))
      } catch (e) {
        if (fueCancelado(e)) return
        setData(null)
        setError(`No se pudieron cargar las métricas: ${e.message}`)
      } finally {
        if (!control.signal.aborted) setCargando(false)
      }
    })()

    return () => control.abort()
  }, [clienteId, periodo])

  // Todos estos campos se leían directo (`data.por_modelo`, `data.palabras_clave.length`).
  // Si el backend no los mandaba, `Object.entries(undefined)` tumbaba la pestaña.
  const porModelo = Object.entries(comoObjeto(data?.por_modelo))
  const palabras = comoArray(data?.palabras_clave)
  const recomendaciones = comoArray(data?.recomendaciones)
  const totalMensajes = Number.isFinite(data?.total) ? data.total : null
  const scorePromedio = Number.isFinite(data?.score_promedio) ? data.score_promedio : null

  const card = (label, contenido, color = 'var(--accent)') => (
    <Card key={label} style={{ padding: '20px 24px', flex: 1, minWidth: '160px' }}>
      <div style={{
        fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
        letterSpacing: '1px', marginBottom: '8px',
      }}>{label}</div>
      <div style={{ fontSize: '32px', fontWeight: 800, color, fontFamily: 'IBM Plex Mono, monospace' }}>
        {contenido}
      </div>
    </Card>
  )

  return (
    <div className="animate-in">
      <div style={{ marginBottom: '28px' }}>
        <h1 style={{ fontSize: '26px', fontWeight: 800, marginBottom: '4px' }}>Analytics</h1>
        <p style={{ color: 'var(--text2)', fontSize: '14px' }}>Desempeño de Sierra por cliente</p>
      </div>

      <div style={{ display: 'flex', gap: '12px', marginBottom: '28px', flexWrap: 'wrap' }}>
        {clientes.length > 0 && (
          <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} style={{
            background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px',
            padding: '10px 16px', color: 'var(--text)', fontSize: '14px', cursor: 'pointer',
          }}>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
        {PERIODOS.map((d) => (
          <button key={d} onClick={() => setPeriodo(d)} style={{
            padding: '10px 18px', borderRadius: '8px', border: '1px solid var(--border)',
            background: periodo === d ? 'var(--accent)' : 'var(--bg2)',
            color: periodo === d ? '#fff' : 'var(--text2)',
            cursor: 'pointer', fontSize: '13px', fontWeight: 600,
          }}>{d}d</button>
        ))}
      </div>

      {error && (
        <Card style={{ borderColor: 'var(--red)', background: 'rgba(239,68,68,0.08)', marginBottom: '20px' }}>
          <div style={{ color: 'var(--red)', fontSize: '14px' }}>{error}</div>
        </Card>
      )}

      {cargando && <div style={{ color: 'var(--text2)', fontFamily: 'IBM Plex Mono, monospace' }}>Cargando…</div>}

      {data && !cargando && (
        <>
          <div style={{ display: 'flex', gap: '16px', marginBottom: '24px', flexWrap: 'wrap' }}>
            {card('Total Mensajes', valor(totalMensajes))}
            {card(
              'Score Promedio',
              scorePromedio === null ? '—' : `${scorePromedio}/100`,
              scorePromedio === null ? 'var(--text3)' : colorScore(scorePromedio),
            )}
            {card('Leads Calientes', valor(data.leads_calientes), 'var(--green)')}
            {card('Tasa Conversión', valor(data.tasa_conversion, '%'))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '24px' }}>
            <Card>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '16px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                Uso por Modelo
              </div>
              {porModelo.length === 0
                ? <div style={{ color: 'var(--text3)', fontSize: '13px' }}>Sin datos aún</div>
                : porModelo.map(([mod, count]) => (
                  <div key={mod} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', color: 'var(--accent)' }}>
                      {String(mod).toUpperCase()}
                    </span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <div style={{ width: '100px', height: '6px', background: 'var(--border)', borderRadius: '3px' }}>
                        {/* porcentaje() evita el Infinity%/NaN% de dividir entre 0 */}
                        <div style={{
                          width: `${porcentaje(count, totalMensajes)}%`, height: '100%',
                          background: 'var(--accent)', borderRadius: '3px',
                        }} />
                      </div>
                      <span style={{ fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace' }}>{count}</span>
                    </div>
                  </div>
                ))
              }
            </Card>

            <Card>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '16px', textTransform: 'uppercase', letterSpacing: '1px' }}>
                Palabras que Convierten
              </div>
              {palabras.length === 0
                ? <div style={{ color: 'var(--text3)', fontSize: '13px' }}>Sin datos aún</div>
                : palabras.map((p, i) => (
                  <div key={p.palabra ?? i} style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '10px', fontSize: '13px', gap: '12px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', color: 'var(--text)' }}>&quot;{p.palabra}&quot;</span>
                    <div style={{ display: 'flex', gap: '12px', whiteSpace: 'nowrap' }}>
                      <span style={{ color: 'var(--text3)' }}>{valor(p.frecuencia, 'x')}</span>
                      <span style={{ color: 'var(--green)', fontWeight: 700 }}>{valor(p.score_promedio, ' pts')}</span>
                    </div>
                  </div>
                ))
              }
            </Card>
          </div>

          {recomendaciones.length > 0 && (
            <Card style={{ background: 'rgba(249,115,22,0.06)', borderColor: 'rgba(249,115,22,0.2)', marginBottom: '24px' }}>
              <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '12px', color: 'var(--accent)' }}>
                RECOMENDACIONES AUTOMÁTICAS
              </div>
              {recomendaciones.map((r, i) => (
                <div key={i} style={{ fontSize: '14px', marginBottom: '8px', color: 'var(--text)' }}>{r}</div>
              ))}
            </Card>
          )}

          <Card>
            <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '16px', textTransform: 'uppercase', letterSpacing: '1px' }}>
              Últimos Mensajes
            </div>
            {mensajes.length === 0
              ? <div style={{ color: 'var(--text3)', fontSize: '14px' }}>Sin mensajes aún. WhatsApp pendiente de conexión.</div>
              : mensajes.map((m, i) => (
                <div key={m.id ?? `${m.telefono}-${i}`} style={{
                  borderBottom: i < mensajes.length - 1 ? '1px solid var(--border)' : 'none',
                  paddingBottom: '12px', marginBottom: '12px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '6px', gap: '12px' }}>
                    <span style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px', color: 'var(--text3)' }}>{m.telefono}</span>
                    <div style={{ display: 'flex', gap: '10px', whiteSpace: 'nowrap' }}>
                      <span style={{ fontSize: '11px', color: colorScore(m.score), fontWeight: 700 }}>
                        Score: {valor(m.score)}
                      </span>
                      {m.modelo && (
                        <span style={{ fontSize: '11px', color: 'var(--accent)', fontFamily: 'IBM Plex Mono, monospace' }}>{m.modelo}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '4px' }}>👤 {m.mensaje_usuario}</div>
                  <div style={{ fontSize: '13px', color: 'var(--text)' }}>🤖 {m.respuesta_agente}</div>
                </div>
              ))
            }
          </Card>
        </>
      )}

      {!cargando && !data && !error && (
        <div style={{ color: 'var(--text3)', fontSize: '14px' }}>
          {clientes.length === 0 ? 'No hay clientes registrados.' : 'Selecciona un cliente para ver analytics.'}
        </div>
      )}
    </div>
  )
}
