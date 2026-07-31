import { useState, useEffect, useCallback } from 'react'
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts'
import { colorScore, promedioScore } from '../lib/scoring'

const Card = ({ children, style = {} }) => (
  <div style={{
    background: 'var(--bg2)', border: '1px solid var(--border)',
    borderRadius: '12px', padding: '24px', ...style,
  }}>{children}</div>
)

const Stat = ({ label, value, sub, color = 'var(--text)' }) => (
  <Card>
    <div style={{
      fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
      letterSpacing: '1px', marginBottom: '12px',
    }}>{label}</div>
    <div style={{
      fontSize: '32px', fontWeight: 800, color,
      fontFamily: 'IBM Plex Mono, monospace', lineHeight: 1,
    }}>{value}</div>
    {sub && <div style={{ fontSize: '12px', color: 'var(--text2)', marginTop: '8px' }}>{sub}</div>}
  </Card>
)

const DIAS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb']

/** Los 7 días que terminan hoy, en orden cronológico. */
function ventanaSieteDias() {
  const hoy = new Date()
  hoy.setHours(0, 0, 0, 0)
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(hoy)
    d.setDate(hoy.getDate() - (6 - i))
    return d
  })
}

const claveDia = (fecha) => fecha.toISOString().slice(0, 10)

export default function Dashboard({ supabase, sistemaStatus }) {
  const [stats, setStats] = useState({ leads: null, mensajes: null, clientesActivos: null, scoreAvg: null })
  const [leadsRecientes, setLeadsRecientes] = useState([])
  const [chartData, setChartData] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const cargarData = useCallback(async () => {
    try {
      const desde = ventanaSieteDias()[0].toISOString()

      const [rLeads, rMensajes, rClientes, rScores, rRecientes, rActividad] = await Promise.all([
        supabase.from('leads').select('*', { count: 'exact', head: true }),
        supabase.from('mensajes').select('*', { count: 'exact', head: true }),
        // Antes se contaban todos los clientes pero la etiqueta decía "activos".
        supabase.from('clientes').select('*', { count: 'exact', head: true }).eq('activo', true),
        supabase.from('leads').select('score').not('score', 'is', null),
        supabase.from('leads')
          .select('id, telefono, score, ultimo_contacto')
          .order('ultimo_contacto', { ascending: false })
          .limit(8),
        supabase.from('leads').select('ultimo_contacto').gte('ultimo_contacto', desde),
      ])

      const fallo = [rLeads, rMensajes, rClientes, rScores, rRecientes, rActividad].find((r) => r.error)
      if (fallo) throw new Error(fallo.error.message)

      setStats({
        leads: rLeads.count ?? 0,
        mensajes: rMensajes.count ?? 0,
        clientesActivos: rClientes.count ?? 0,
        // promedioScore ignora los nulos en vez de contarlos como cero, y
        // devuelve null cuando no hay ni un score — "todavía no hay datos" y
        // "todos malísimos" no son lo mismo.
        scoreAvg: promedioScore((rScores.data || []).map((s) => s.score)),
      })
      setLeadsRecientes(rRecientes.data || [])

      // Actividad real por día. Antes esta gráfica era Math.random() y, como
      // cargarData corre cada 30s, se redibujaba con números nuevos cada medio
      // minuto. Ahora agrupa los leads reales de la ventana de 7 días.
      const conteo = new Map()
      ;(rActividad.data || []).forEach((row) => {
        if (!row.ultimo_contacto) return
        const f = new Date(row.ultimo_contacto)
        if (Number.isNaN(f.getTime())) return
        const k = claveDia(f)
        conteo.set(k, (conteo.get(k) || 0) + 1)
      })
      setChartData(ventanaSieteDias().map((fecha, i) => ({
        dia: i === 6 ? 'Hoy' : DIAS[fecha.getDay()],
        leads: conteo.get(claveDia(fecha)) || 0,
      })))

      setError(null)
    } catch (e) {
      console.error(e)
      // Antes el catch solo hacía console.error, así que un fallo de red se veía
      // idéntico a "no hay datos": ceros por todos lados sin ninguna señal.
      setError(e.message || 'No se pudieron cargar los datos')
    } finally {
      setLoading(false)
    }
  }, [supabase])

  useEffect(() => {
    cargarData()
    const interval = setInterval(cargarData, 30000)
    return () => clearInterval(interval)
  }, [cargarData])

  if (loading) return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '60vh' }}>
      <div style={{ fontFamily: 'IBM Plex Mono, monospace', color: 'var(--accent)', fontSize: '14px' }}>
        Cargando datos…
      </div>
    </div>
  )

  const num = (v) => (Number.isFinite(v) ? v : '—')
  const hayActividad = chartData.some((d) => d.leads > 0)

  return (
    <div className="animate-in">
      <div style={{ marginBottom: '32px' }}>
        <h1 style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '-0.5px' }}>Dashboard</h1>
        <p style={{ color: 'var(--text2)', marginTop: '4px', fontSize: '14px' }}>
          Actualizado cada 30s{sistemaStatus?.version ? ` · Sierra ${sistemaStatus.version}` : ''}
        </p>
      </div>

      {error && (
        <Card style={{ borderColor: 'var(--red)', background: 'rgba(239,68,68,0.08)', marginBottom: '16px' }}>
          <div style={{ color: 'var(--red)', fontSize: '14px' }}>
            No se pudo leer Supabase: {error}
          </div>
          <div style={{ color: 'var(--text2)', fontSize: '12px', marginTop: '6px' }}>
            Las cifras de abajo pueden estar desactualizadas.
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <Stat label="Leads Totales" value={num(stats.leads)} sub="en Supabase" color="var(--accent)" />
        <Stat label="Mensajes" value={num(stats.mensajes)} sub="procesados" color="var(--blue)" />
        <Stat label="Clientes" value={num(stats.clientesActivos)} sub="activos" color="var(--green)" />
        <Stat
          label="Score Promedio"
          value={stats.scoreAvg === null ? '—' : `${stats.scoreAvg}/100`}
          sub={stats.scoreAvg === null ? 'sin leads puntuados' : 'calidad leads'}
          color={stats.scoreAvg === null ? 'var(--text3)' : colorScore(stats.scoreAvg)}
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <Card>
          <div style={{
            fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
            letterSpacing: '1px', marginBottom: '20px',
          }}>Leads · últimos 7 días</div>
          {hayActividad ? (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={chartData}>
                <defs>
                  <linearGradient id="gradLeads" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="dia" stroke="var(--text3)" tick={{ fontSize: 11 }} />
                <YAxis stroke="var(--text3)" tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip contentStyle={{
                  background: 'var(--bg3)', border: '1px solid var(--border)',
                  borderRadius: '8px', fontSize: '12px',
                }} />
                <Area type="monotone" dataKey="leads" stroke="var(--accent)" fill="url(#gradLeads)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div style={{
              height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center',
              textAlign: 'center', color: 'var(--text3)', fontSize: '13px', lineHeight: 1.6,
            }}>
              Sin leads registrados en los últimos 7 días.
            </div>
          )}
        </Card>

        <Card>
          <div style={{
            fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
            letterSpacing: '1px', marginBottom: '20px',
          }}>Leads Recientes</div>
          {leadsRecientes.length === 0 ? (
            <div style={{
              color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px',
              textAlign: 'center', marginTop: '60px',
            }}>Sin leads aún</div>
          ) : (
            leadsRecientes.map((lead, i) => (
              <div key={lead.id ?? `${lead.telefono}-${i}`} style={{
                display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                padding: '10px 0',
                borderBottom: i < leadsRecientes.length - 1 ? '1px solid var(--border)' : 'none',
              }}>
                <div style={{ fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px' }}>
                  {lead.telefono?.slice(-8) || '—'}
                </div>
                <div style={{
                  padding: '3px 10px', borderRadius: '20px', fontSize: '11px',
                  fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700,
                  background: 'var(--bg3)', color: colorScore(lead.score),
                }}>
                  {Number.isFinite(lead.score) ? `${lead.score}/100` : 'sin score'}
                </div>
              </div>
            ))
          )}
        </Card>
      </div>

      <Card>
        <div style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', marginBottom: '16px',
        }}>Estado del Sistema</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '16px' }}>
          {[
            { label: 'Sierra Agent', ok: sistemaStatus?.status === 'ok' },
            { label: 'Supabase', ok: !error },
            { label: 'Redis', ok: sistemaStatus?.redis === 'conectado' },
            { label: 'Modelo IA', ok: Boolean(sistemaStatus?.modelo_activo), value: sistemaStatus?.modelo_activo?.toUpperCase() },
          ].map((item) => (
            <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <div style={{
                width: '8px', height: '8px', borderRadius: '50%', flexShrink: 0,
                background: item.ok ? 'var(--green)' : 'var(--red)',
                animation: 'pulse-dot 2s infinite',
              }} />
              <div>
                <div style={{ fontSize: '12px', color: 'var(--text2)' }}>{item.label}</div>
                {item.value && (
                  <div style={{ fontSize: '11px', color: 'var(--accent)', fontFamily: 'IBM Plex Mono, monospace' }}>
                    {item.value}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  )
}
