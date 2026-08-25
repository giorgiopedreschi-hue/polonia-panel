import { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { API_BASE } from '../lib/config'
import { getJSON, postJSON, comoArray, fueCancelado, ApiError } from '../lib/api'
import { veredictoScore, tieneScore } from '../lib/scoring'
import { ScoreBadge, SimulacionDetalle } from './MiroFish'
import { generarPanel, resumirPanel, PANEL_MIN, PANEL_MAX, PANEL_POR_DEFECTO } from '../lib/panel'

const OBJETIVOS = [
  { value: 'cierre', label: 'Cierre de venta' },
  { value: 'agendar', label: 'Agendar reunión' },
  { value: 'lead', label: 'Capturar lead' },
  { value: 'info', label: 'Informar' },
]

const FORM_VACIO = {
  nombre: '', descripcion: '', objetivo: 'agendar',
  tono: 'profesional y amigable', cta: '', horario_atencion: 'Lunes-Viernes 9:00-18:00',
}
const CREATIVO_VACIO = { copy: '', cta: '', imagen_desc: '', segmento: '' }

// MiroFish tarda ~30s. Sondeamos cada 5s hasta 90s y después nos rendimos
// avisando — antes el corte era mudo y dejaba el spinner girando para siempre.
const POLL_INTERVALO_MS = 5000
const POLL_MAX_MS = 90000

export default function Campanas() {
  const [clientes, setClientes] = useState([])
  const [clienteId, setClienteId] = useState('')
  const [campanas, setCampanas] = useState([])
  const [simulaciones, setSimulaciones] = useState({})
  const [modo, setModo] = useState('lista')
  const [saving, setSaving] = useState(false)
  const [simulando, setSimulando] = useState(false)
  const [cargando, setCargando] = useState(false)
  const [msg, setMsg] = useState(null)   // { tipo: 'ok' | 'error', texto }
  const [errorCarga, setErrorCarga] = useState(null)
  const [productos, setProductos] = useState([{ nombre: '', precio: '', descripcion: '' }])
  const [usarMiroFish, setUsarMiroFish] = useState(true)
  const [tamanoPanel, setTamanoPanel] = useState(PANEL_POR_DEFECTO)
  const [form, setForm] = useState(FORM_VACIO)
  const [creativo, setCreativo] = useState(CREATIVO_VACIO)

  // Cancela el sondeo en curso cuando cambia el cliente o se desmonta la
  // pestaña. Sin esto el polling seguía vivo contra el cliente anterior y al
  // resolver pisaba la lista del cliente actual con datos ajenos.
  const pollAbort = useRef(null)

  // El jurado se deriva del segmento y es determinista, así que dos versiones
  // de un mismo creativo se juzgan contra exactamente el mismo panel.
  const panel = useMemo(
    () => generarPanel(creativo.segmento, tamanoPanel),
    [creativo.segmento, tamanoPanel]
  )
  const resumen = useMemo(() => resumirPanel(panel), [panel])

  const ok = (texto) => setMsg({ tipo: 'ok', texto })
  const error = (texto) => setMsg({ tipo: 'error', texto })

  useEffect(() => {
    const control = new AbortController()
    getJSON(`${API_BASE}/clientes`, { signal: control.signal })
      .then((d) => {
        const lista = comoArray(d.clientes)
        setClientes(lista)
        if (lista.length > 0) setClienteId((actual) => actual || lista[0].id)
      })
      .catch((e) => {
        if (!fueCancelado(e)) setErrorCarga(`No se pudieron cargar los clientes: ${e.message}`)
      })
    return () => control.abort()
  }, [])

  /** Trae el historial de simulaciones del cliente en UNA sola petición. */
  const cargarSimulaciones = useCallback(async (id, signal) => {
    const sd = await getJSON(`${API_BASE}/simular/historial/${id}`, { signal })
    const mapa = {}
    comoArray(sd.simulaciones).forEach((s) => {
      if (s.campana_id) mapa[s.campana_id] = s.analisis
    })
    return mapa
  }, [])

  useEffect(() => {
    if (!clienteId) return
    const control = new AbortController()
    setCargando(true)
    setErrorCarga(null)

    ;(async () => {
      try {
        const d = await getJSON(`${API_BASE}/campanas/${clienteId}`, { signal: control.signal })
        const camps = comoArray(d.campanas)
        setCampanas(camps)

        // Antes esto vivía dentro de un forEach sobre las campañas, así que
        // disparaba N peticiones idénticas a la misma URL y cada respuesta
        // reemplazaba el mapa completo. Es una sola llamada por cliente.
        if (camps.some((c) => c.simulacion_id)) {
          setSimulaciones(await cargarSimulaciones(clienteId, control.signal))
        } else {
          setSimulaciones({})
        }
      } catch (e) {
        if (!fueCancelado(e)) {
          setCampanas([])
          setErrorCarga(`No se pudieron cargar las campañas: ${e.message}`)
        }
      } finally {
        if (!control.signal.aborted) setCargando(false)
      }
    })()

    return () => {
      control.abort()
      pollAbort.current?.abort()   // cambiar de cliente cancela la simulación en curso
      setSimulando(false)
    }
  }, [clienteId, cargarSimulaciones])

  const agregarProducto = () => setProductos((p) => [...p, { nombre: '', precio: '', descripcion: '' }])
  const removeProducto = (i) => setProductos((p) => p.filter((_, idx) => idx !== i))

  // `[...productos]` copia el array pero no los objetos de dentro, así que
  // `updated[i][field] = val` mutaba el estado actual. Reemplazamos el objeto.
  const updateProducto = (i, field, val) =>
    setProductos((p) => p.map((item, idx) => (idx === i ? { ...item, [field]: val } : item)))

  /**
   * Sondea hasta que la campaña tenga score. Bucle en vez de recursión: un
   * único punto de salida, y todos los caminos apagan el spinner.
   */
  const sondearSimulacion = useCallback(async (campanaId, idCliente) => {
    const control = new AbortController()
    pollAbort.current?.abort()
    pollAbort.current = control

    const limite = Date.now() + POLL_MAX_MS
    try {
      while (Date.now() < limite) {
        await new Promise((r) => setTimeout(r, POLL_INTERVALO_MS))
        if (control.signal.aborted) return

        const d = await getJSON(`${API_BASE}/campanas/${idCliente}`, { signal: control.signal })
        const camps = comoArray(d.campanas)
        const camp = camps.find((c) => c.id === campanaId)

        if (camp && tieneScore(camp.simulacion_score)) {
          setCampanas(camps)
          try {
            setSimulaciones(await cargarSimulaciones(idCliente, control.signal))
          } catch { /* el detalle es opcional: el score ya se muestra */ }
          ok(`Campaña guardada. MiroFish: ${camp.simulacion_score}/100 — ${veredictoScore(camp.simulacion_score)}`)
          return
        }
      }
      // Se agotó el tiempo. Antes esto era un `return` mudo.
      error('MiroFish no devolvió resultado en 90s. La campaña sí se guardó — recarga en un momento para ver el score.')
    } catch (e) {
      if (fueCancelado(e)) return
      error(`Se perdió el seguimiento de la simulación: ${e.message}. La campaña se guardó.`)
    } finally {
      if (!control.signal.aborted) setSimulando(false)
      if (pollAbort.current === control) pollAbort.current = null
    }
  }, [cargarSimulaciones])

  useEffect(() => () => pollAbort.current?.abort(), [])

  const guardar = async () => {
    if (!form.nombre.trim()) return error('El nombre de la campaña es requerido')
    if (!clienteId) return error('Selecciona un cliente')

    setSaving(true)
    setMsg(null)
    const idCliente = clienteId
    try {
      const body = {
        cliente_id: idCliente,
        datos_campana: { ...form, productos: productos.filter((p) => p.nombre.trim()) },
      }
      const conSimulacion = usarMiroFish && creativo.copy.trim() && creativo.cta.trim()
      if (conSimulacion) {
        // El panel viaja junto al creativo. Un backend que aún no lo lea
        // ignorará el campo y seguirá usando sus 6 agentes de siempre.
        body.creativo = { ...creativo, panel, agentes: panel.length }
      }

      const d = await postJSON(`${API_BASE}/entrenar-campana`, body)

      // Refrescamos la lista antes de limpiar, para que si algo falla aquí el
      // usuario no se quede sin lo que escribió.
      try {
        const lista = await getJSON(`${API_BASE}/campanas/${idCliente}`)
        setCampanas(comoArray(lista.campanas))
      } catch { /* no es fatal: el guardado ya ocurrió */ }

      setModo('lista')
      setForm(FORM_VACIO)
      setProductos([{ nombre: '', precio: '', descripcion: '' }])
      setCreativo(CREATIVO_VACIO)

      const campanaId = d.campana?.id
      if (d.simulacion === 'en_proceso' && campanaId) {
        setSimulando(true)
        ok('Campaña guardada. MiroFish simulando… (~30 seg)')
        sondearSimulacion(campanaId, idCliente)
      } else if (d.simulacion === 'en_proceso') {
        // El backend dijo que simula pero no mandó el id: no hay a qué sondear.
        ok('Campaña guardada. La simulación quedó en proceso — recarga en un momento para ver el score.')
      } else {
        ok('Campaña guardada.')
      }
    } catch (e) {
      error(e instanceof ApiError ? e.message : `Error inesperado: ${e.message}`)
    } finally {
      setSaving(false)
    }
  }

  const input = (label, key, placeholder = '', textarea = false, obj = null, setObj = null) => {
    const valor = obj ? obj[key] : form[key]
    const alCambiar = (e) =>
      obj ? setObj({ ...obj, [key]: e.target.value }) : setForm((f) => ({ ...f, [key]: e.target.value }))
    const estilo = {
      width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)',
      borderRadius: '8px', padding: '10px 14px', color: 'var(--text)', fontSize: '14px',
      boxSizing: 'border-box',
    }
    return (
      <div style={{ marginBottom: '16px' }}>
        <label style={{
          fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', display: 'block', marginBottom: '6px',
        }}>{label}</label>
        {textarea
          ? <textarea value={valor} onChange={alCambiar} placeholder={placeholder} rows={3} style={{ ...estilo, resize: 'vertical' }} />
          : <input value={valor} onChange={alCambiar} placeholder={placeholder} style={estilo} />}
      </div>
    )
  }

  const puedeSimular = usarMiroFish && creativo.copy.trim() && creativo.cta.trim()

  return (
    <div className="animate-in">
      <div style={{ marginBottom: '28px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h1 style={{ fontSize: '26px', fontWeight: 800, marginBottom: '4px' }}>Campañas IA</h1>
          <p style={{ color: 'var(--text2)', fontSize: '14px' }}>
            Simula el creativo con MiroFish antes de lanzarlo a Meta
          </p>
        </div>
        <button onClick={() => setModo(modo === 'nueva' ? 'lista' : 'nueva')} style={{
          padding: '10px 20px', background: 'var(--accent)', color: '#fff', border: 'none',
          borderRadius: '8px', cursor: 'pointer', fontWeight: 700, fontSize: '14px',
        }}>
          {modo === 'nueva' ? '← Volver' : '+ Nueva Campaña'}
        </button>
      </div>

      <div style={{ marginBottom: '24px' }}>
        {clientes.length === 0 && !errorCarga ? (
          <div style={{ color: 'var(--text3)', fontSize: '13px' }}>
            No hay clientes registrados. Crea uno en la pestaña Clientes.
          </div>
        ) : (
          <select value={clienteId} onChange={(e) => setClienteId(e.target.value)} style={{
            background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '8px',
            padding: '10px 16px', color: 'var(--text)', fontSize: '14px', cursor: 'pointer',
          }}>
            {clientes.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        )}
      </div>

      {errorCarga && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px', marginBottom: '20px',
          background: 'rgba(239,68,68,0.1)', border: '1px solid var(--red)',
          color: 'var(--red)', fontSize: '14px',
        }}>{errorCarga}</div>
      )}

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px', marginBottom: '20px',
          background: msg.tipo === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)'}`,
          color: msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)',
          fontSize: '14px', display: 'flex', alignItems: 'center', gap: '8px',
        }}>
          {simulando && <span style={{ display: 'inline-block', animation: 'spin 1s linear infinite', fontSize: '16px' }}>⟳</span>}
          {msg.texto}
        </div>
      )}

      {modo === 'lista' && (
        <div>
          {cargando ? (
            <div style={{ color: 'var(--text3)', fontSize: '14px', padding: '40px 0' }}>Cargando campañas…</div>
          ) : campanas.length === 0 ? (
            <div style={{ color: 'var(--text3)', fontSize: '14px', padding: '40px 0' }}>
              {errorCarga ? 'No se pudo cargar la lista.' : 'No hay campañas. Crea la primera.'}
            </div>
          ) : (
            campanas.map((c) => (
              <div key={c.id} style={{
                background: 'var(--bg2)',
                border: `1px solid ${c.activa ? 'var(--green)' : 'var(--border)'}`,
                borderRadius: '12px', padding: '20px', marginBottom: '12px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '16px', marginBottom: '4px' }}>{c.nombre}</div>
                    {c.descripcion && (
                      <div style={{ fontSize: '13px', color: 'var(--text2)', marginBottom: '8px' }}>{c.descripcion}</div>
                    )}
                    <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                      {c.objetivo && (
                        <span style={{
                          fontSize: '11px', background: 'rgba(249,115,22,0.1)', color: 'var(--accent)',
                          padding: '3px 8px', borderRadius: '4px',
                        }}>{c.objetivo}</span>
                      )}
                      {c.tono && (
                        <span style={{ fontSize: '11px', color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace' }}>{c.tono}</span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '8px' }}>
                    {c.activa && (
                      <span style={{
                        fontSize: '11px', background: 'rgba(16,185,129,0.1)', color: 'var(--green)',
                        padding: '4px 10px', borderRadius: '20px', fontWeight: 700,
                      }}>ACTIVA</span>
                    )}
                    <ScoreBadge score={c.simulacion_score} veredicto={c.simulacion_veredicto} agentes={c.simulacion_agentes} />
                  </div>
                </div>

                {comoArray(c.productos).length > 0 && (
                  <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
                    <div style={{ fontSize: '11px', color: 'var(--text3)', marginBottom: '6px' }}>PRODUCTOS</div>
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                      {comoArray(c.productos).map((p, i) => (
                        <span key={`${p.nombre}-${i}`} style={{
                          fontSize: '12px', background: 'var(--bg3)', border: '1px solid var(--border)',
                          padding: '4px 10px', borderRadius: '6px',
                        }}>
                          {p.nombre}{p.precio ? ` · ${p.precio}` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <SimulacionDetalle sim={simulaciones[c.id]} />
              </div>
            ))
          )}
        </div>
      )}

      {modo === 'nueva' && (
        <div style={{ background: 'var(--bg2)', border: '1px solid var(--border)', borderRadius: '12px', padding: '28px' }}>
          <div style={{ fontSize: '16px', fontWeight: 700, marginBottom: '24px' }}>Nueva Campaña</div>

          {input('Nombre de la campaña', 'nombre', 'Ej: Clan Automotriz - Abril 2026')}
          {input('Descripción del negocio', 'descripcion', 'Qué vende, a quién, dónde…', true)}

          <div style={{ marginBottom: '16px' }}>
            <label style={{
              fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase',
              letterSpacing: '1px', display: 'block', marginBottom: '6px',
            }}>Objetivo</label>
            <select
              value={form.objetivo}
              onChange={(e) => setForm((f) => ({ ...f, objetivo: e.target.value }))}
              style={{
                width: '100%', background: 'var(--bg3)', border: '1px solid var(--border)',
                borderRadius: '8px', padding: '10px 14px', color: 'var(--text)', fontSize: '14px',
              }}
            >
              {OBJETIVOS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>

          {input('Tono de voz', 'tono', 'Ej: profesional y urgente')}
          {input('Call to Action', 'cta', 'Ej: Agenda tu prueba de manejo gratis')}
          {input('Horario de atención', 'horario_atencion', 'Ej: Lunes-Sábado 9:00-19:00')}

          <div style={{ marginBottom: '20px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
              <label style={{
                fontSize: '12px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1px',
              }}>Productos / Servicios</label>
              <button onClick={agregarProducto} style={{
                fontSize: '12px', color: 'var(--accent)', background: 'none', border: 'none',
                cursor: 'pointer', fontWeight: 700,
              }}>+ Agregar</button>
            </div>
            {productos.map((p, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 2fr auto', gap: '8px', marginBottom: '8px' }}>
                {['nombre', 'precio', 'descripcion'].map((campo) => (
                  <input
                    key={campo}
                    placeholder={campo[0].toUpperCase() + campo.slice(1)}
                    value={p[campo]}
                    onChange={(e) => updateProducto(i, campo, e.target.value)}
                    style={{
                      background: 'var(--bg3)', border: '1px solid var(--border)', borderRadius: '6px',
                      padding: '8px 12px', color: 'var(--text)', fontSize: '13px', minWidth: 0,
                    }}
                  />
                ))}
                <button
                  onClick={() => removeProducto(i)}
                  disabled={productos.length === 1}
                  title={productos.length === 1 ? 'Debe quedar al menos una fila' : 'Quitar'}
                  style={{
                    background: 'rgba(239,68,68,0.1)', border: 'none', borderRadius: '6px',
                    color: 'var(--red)', cursor: productos.length === 1 ? 'not-allowed' : 'pointer',
                    padding: '0 10px', fontSize: '16px', opacity: productos.length === 1 ? 0.4 : 1,
                  }}
                >×</button>
              </div>
            ))}
          </div>

          <div style={{ marginBottom: '24px', border: '1px solid var(--border)', borderRadius: '12px', overflow: 'hidden' }}>
            <div style={{
              padding: '14px 20px', background: 'rgba(249,115,22,0.05)',
              borderBottom: usarMiroFish ? '1px solid var(--border)' : 'none',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{ fontWeight: 700, fontSize: '14px' }}>🐟 Simulación MiroFish</div>
                <div style={{ fontSize: '12px', color: 'var(--text3)' }}>
                  Estima la reacción al creativo antes de lanzar a Meta
                </div>
              </div>
              <button
                type="button"
                onClick={() => setUsarMiroFish(!usarMiroFish)}
                aria-pressed={usarMiroFish}
                style={{
                  display: 'flex', alignItems: 'center', gap: '8px', background: 'none',
                  border: 'none', cursor: 'pointer', padding: 0,
                }}
              >
                <span style={{ fontSize: '12px', color: 'var(--text2)' }}>
                  {usarMiroFish ? 'Activado' : 'Desactivado'}
                </span>
                <span style={{
                  width: '40px', height: '22px', borderRadius: '11px', display: 'block',
                  background: usarMiroFish ? 'var(--accent)' : 'var(--border)',
                  position: 'relative', transition: 'background 0.2s',
                }}>
                  <span style={{
                    position: 'absolute', top: '3px', left: usarMiroFish ? '21px' : '3px',
                    width: '16px', height: '16px', borderRadius: '50%', background: '#fff',
                    transition: 'left 0.2s',
                  }} />
                </span>
              </button>
            </div>

            {usarMiroFish && (
              <div style={{ padding: '20px' }}>
                <div style={{ fontSize: '12px', color: 'var(--text3)', marginBottom: '16px' }}>
                  Un panel de agentes IA reaccionará a tu creativo. Su perfil —edad, género,
                  ocupación y lugar— sale del segmento que escribas abajo.
                </div>
                {input('Copy del anuncio', 'copy', 'Texto exacto del anuncio de Facebook/Instagram…', true, creativo, setCreativo)}
                {input('CTA del anuncio', 'cta', 'Ej: Cotiza ahora, Escríbenos, Ver oferta', false, creativo, setCreativo)}
                {input('Descripción de la imagen', 'imagen_desc', 'Ej: Hilux en camino de tierra al amanecer…', false, creativo, setCreativo)}
                {input('Segmento objetivo', 'segmento', 'Ej: Hombres 30-55, empresarios, Trujillo', false, creativo, setCreativo)}

                <div style={{
                  marginBottom: '16px', padding: '14px', background: 'var(--bg3)',
                  border: '1px solid var(--border)', borderRadius: '8px',
                }}>
                  <div style={{
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    marginBottom: '10px', gap: '12px', flexWrap: 'wrap',
                  }}>
                    <label style={{
                      fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
                      letterSpacing: '1px',
                    }}>Tamaño del panel</label>
                    <span style={{
                      fontSize: '13px', fontWeight: 700, color: 'var(--accent)',
                      fontFamily: 'IBM Plex Mono, monospace',
                    }}>{tamanoPanel} agentes</span>
                  </div>

                  <input
                    type="range" min={PANEL_MIN} max={PANEL_MAX} step={1}
                    value={tamanoPanel}
                    onChange={(e) => setTamanoPanel(Number(e.target.value))}
                    style={{ width: '100%', accentColor: 'var(--accent)' }}
                  />

                  <div style={{
                    display: 'flex', justifyContent: 'space-between',
                    fontSize: '10px', color: 'var(--text3)', marginBottom: '12px',
                  }}>
                    <span>{PANEL_MIN} · rápido</span>
                    <span>{PANEL_MAX} · preciso</span>
                  </div>

                  {/* Un panel grande cuesta y tarda: son llamadas al modelo por
                      agente. Mejor decirlo aquí que sorprender con la factura. */}
                  <div style={{
                    fontSize: '11px', color: tamanoPanel > 50 ? 'var(--accent)' : 'var(--text3)',
                    lineHeight: 1.6, marginBottom: '12px',
                  }}>
                    Precisión ±{Math.max(1, Math.round(100 / tamanoPanel / 2))} pts ·
                    ~{Math.ceil(tamanoPanel / 6)}× el costo y la duración de un panel de 6
                    {tamanoPanel > 50 && ' · puede tardar varios minutos'}
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                    {resumen.porPostura.map((p) => (
                      <span key={p.etiqueta} style={{
                        fontSize: '11px', background: 'var(--bg2)', border: '1px solid var(--border)',
                        borderRadius: '20px', padding: '3px 10px', color: 'var(--text2)',
                      }}>
                        {p.etiqueta} <b style={{ color: 'var(--text)' }}>{p.n}</b>
                      </span>
                    ))}
                  </div>

                  <div style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '10px' }}>
                    {creativo.segmento.trim()
                      ? `Edades ${resumen.edadMin}-${resumen.edadMax} · ${
                          Object.entries(resumen.generos)
                            .map(([g, n]) => `${n} ${g}${n > 1 ? 's' : ''}`)
                            .join(' · ')
                        }`
                      : 'Sin segmento: panel genérico. Descríbelo arriba para afinarlo.'}
                  </div>
                </div>
                {!puedeSimular && (
                  <div style={{
                    fontSize: '12px', color: 'var(--text3)', padding: '8px 12px',
                    background: 'var(--bg3)', borderRadius: '6px',
                  }}>
                    ⚠️ Copy y CTA son requeridos para simular. Si los dejas vacíos, se guarda sin simular.
                  </div>
                )}
              </div>
            )}
          </div>

          <button onClick={guardar} disabled={saving} style={{
            width: '100%', padding: '14px',
            background: saving ? 'var(--border)' : 'var(--accent)',
            color: '#fff', border: 'none', borderRadius: '8px', fontWeight: 700, fontSize: '15px',
            cursor: saving ? 'not-allowed' : 'pointer',
          }}>
            {saving ? 'Guardando…' : puedeSimular ? '🐟 Guardar + Simular con MiroFish' : '🚀 Guardar Campaña'}
          </button>
        </div>
      )}

      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  )
}
