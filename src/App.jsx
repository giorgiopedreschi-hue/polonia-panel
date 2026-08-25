import { useState, useEffect, useMemo } from 'react'
import Dashboard from './components/Dashboard'
import Clientes from './components/Clientes'
import Campanas from './components/Campanas'
import Analytics from './components/Analytics'
import Agente from './components/Agente'
import Flujos from './components/Flujos'
import ErrorBoundary from './components/ErrorBoundary'
import ConfigError from './components/ConfigError'
import Login from './components/Login'
import { API_BASE, erroresConfig, FASE } from './lib/config'
import { supabase } from './lib/supabase'
import { useSesion } from './lib/useSesion'
import { getJSON } from './lib/api'

const TABS = [
  { id: 'dashboard', label: 'Dashboard',   fase: 1 },
  { id: 'clientes',  label: 'Clientes',    fase: 1 },
  { id: 'campanas',  label: 'Campañas IA', fase: 1 },
  { id: 'flujos',    label: 'Flujos N8n',  fase: 1 },
  { id: 'analytics', label: 'Analytics',   fase: 2 },
  { id: 'agente',    label: 'Agente IA',   fase: 2 },
]

const HEALTH_MS = 30000

export default function App() {
  // Sin credenciales no tiene sentido montar nada: antes se creaba el cliente
  // igual y cada consulta fallaba por separado sin explicar por qué.
  if (erroresConfig.length > 0) return <ConfigError errores={erroresConfig} />
  return <Puerta />
}

/** Decide entre pantalla de carga, login y panel según la sesión. */
function Puerta() {
  const sesion = useSesion()

  if (sesion === undefined) {
    return (
      <div style={{
        minHeight: '100vh', display: 'flex', alignItems: 'center',
        justifyContent: 'center', background: 'var(--bg)',
        color: 'var(--text3)', fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px',
      }}>Comprobando sesión…</div>
    )
  }

  if (sesion === null) return <Login />
  return <Panel sesion={sesion} />
}

function Panel({ sesion }) {
  const visibles = useMemo(() => TABS.filter((t) => t.fase <= FASE), [])
  const [tab, setTab] = useState(visibles[0].id)
  const [sistemaStatus, setSistemaStatus] = useState(null)
  // 'conectando' evita pintar OFFLINE en rojo antes de la primera respuesta.
  const [conexion, setConexion] = useState('conectando')
  const [hoy, setHoy] = useState(() => new Date())

  useEffect(() => {
    let vivo = true
    const control = new AbortController()

    const check = async () => {
      try {
        // getJSON trae timeout propio: antes un endpoint colgado dejaba
        // peticiones vivas acumulándose cada 30s para siempre.
        const d = await getJSON(`${API_BASE}/health`, { signal: control.signal, timeoutMs: 10000 })
        if (!vivo) return
        setSistemaStatus(d)
        setConexion(d?.status === 'ok' ? 'ok' : 'error')
      } catch {
        if (!vivo) return
        setSistemaStatus(null)
        setConexion('error')
      }
    }

    check()
    const t = setInterval(check, HEALTH_MS)
    return () => { vivo = false; control.abort(); clearInterval(t) }
  }, [])

  // La fecha se calculaba una vez en el render: una pestaña abierta pasada la
  // medianoche seguía mostrando el día anterior indefinidamente.
  useEffect(() => {
    const t = setInterval(() => {
      setHoy((prev) => {
        const ahora = new Date()
        return ahora.toDateString() === prev.toDateString() ? prev : ahora
      })
    }, 60000)
    return () => clearInterval(t)
  }, [])

  const estado = {
    conectando: { texto: 'CONECTANDO', color: 'var(--text3)', dot: 'dot-gray' },
    ok:         { texto: 'ONLINE',     color: 'var(--green)', dot: 'dot-green' },
    error:      { texto: 'OFFLINE',    color: 'var(--red)',   dot: 'dot-red' },
  }[conexion]

  const tabActual = visibles.find((t) => t.id === tab) || visibles[0]

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="logo-text">Polon<span className="logo-accent">IA</span></div>
          <div className="logo-sub">Fase {FASE} · Social Verse</div>
        </div>

        <div className="sidebar-status">
          <div className="status-label">Sierra Agent</div>
          <div className="status-indicator">
            <div className={`dot ${estado.dot}`} />
            <span className="status-text" style={{ color: estado.color }}>{estado.texto}</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {visibles.map((t) => (
            <button
              key={t.id}
              className={`nav-btn ${tab === t.id ? 'active' : ''}`}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-date mono">
            {hoy.toLocaleDateString('es-MX', {
              weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
            })}
          </div>

          <div style={{
            marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border)',
          }}>
            <div style={{
              fontSize: '11px', color: 'var(--text2)', marginBottom: '6px',
              overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
            }} title={sesion.user?.email}>
              {sesion.user?.email}
            </div>
            <button
              onClick={() => supabase.auth.signOut()}
              style={{
                background: 'none', border: 'none', padding: 0,
                color: 'var(--text3)', cursor: 'pointer', fontSize: '11px',
                textDecoration: 'underline',
              }}
            >Cerrar sesión</button>
          </div>

          {FASE === 1 && (
            <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '12px', lineHeight: 1.5 }}>
              Fase 2 (WhatsApp) oculta.<br />Actívala con VITE_FASE=2
            </div>
          )}
        </div>
      </aside>

      <main className="main">
        {/* Una frontera por pestaña: un fallo queda contenido en su sección en
            vez de tumbar el panel completo y dejar la página en blanco. */}
        <ErrorBoundary key={tabActual.id} seccion={tabActual.label}>
          {tab === 'dashboard' && <Dashboard supabase={supabase} sistemaStatus={sistemaStatus} />}
          {tab === 'clientes'  && <Clientes supabase={supabase} />}
          {tab === 'campanas'  && <Campanas />}
          {tab === 'flujos'    && <Flujos />}
          {tab === 'analytics' && <Analytics />}
          {tab === 'agente'    && <Agente sistemaStatus={sistemaStatus} setSistemaStatus={setSistemaStatus} />}
        </ErrorBoundary>
      </main>
    </div>
  )
}
