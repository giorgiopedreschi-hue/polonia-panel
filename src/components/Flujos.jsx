import { useState, useEffect, useRef, useCallback } from 'react'
import { N8N_BASE, n8nEstado } from '../lib/config'
import { getJSON, postJSON, comoArray } from '../lib/api'
import { emparejar } from '../lib/n8n'

const Card = ({ children, style = {} }) => (
  <div style={{
    background: 'var(--bg2)', border: '1px solid var(--border)',
    borderRadius: '12px', padding: '24px', ...style,
  }}>{children}</div>
)

const LS_API_KEY = 'n8n_api_key'
const LS_TELEGRAM = 'n8n_telegram'

const FLUJOS_TEMPLATE = [
  { id: 'meta-leads',   nombre: 'Meta Lead Ads → Sierra', desc: 'Recibe leads de Meta Ads y los envía al agente Sierra con detección de cliente nuevo/existente', nodos: 3, icon: '◈', n8nName: 'Meta Lead Ads' },
  { id: 'meta-sierra',  nombre: 'Meta → Sierra v4.0',     desc: 'Recibe mensajes WhatsApp de Meta y los envía al agente Sierra', nodos: 7, icon: '◉', n8nName: 'Meta Sierra' },
  { id: 'score-alert',  nombre: 'Score Alto → Telegram',  desc: 'Notifica cuando un lead supera score 80/100', nodos: 3, icon: '◑', n8nName: 'Score Alto' },
  { id: 'daily-report', nombre: 'Reporte Diario',         desc: 'Envía métricas del día a Telegram cada noche', nodos: 4, icon: '◎', n8nName: 'Reporte Diario' },
]

const CODIGO_EXTRAER_LEAD =
  "const d = $input.first().json; const f = {}; (d.field_data || []).forEach(x => {f[x.name] = x.values?.[0] || '';}); " +
  "const t = (f.telefono || f.phone || '').replace(/[^\\d+]/g, ''); let p = t.startsWith('+51') ? 'PE' : 'AR'; " +
  "return [{nombre: f.nombre || 'Lead', email: f.email || '', telefono: t, pais: p}];"

/**
 * El JSON del workflow se genera en el momento con las credenciales que el
 * usuario introdujo. Antes el bot token de Telegram estaba escrito en el código
 * fuente, así que viajaba en el bundle y se imprimía en pantalla.
 * `active` no va en el POST: la API v1 de n8n lo rechaza en la creación.
 */
const construirWorkflow = ({ botToken, chatId }) => ({
  name: 'Meta Lead Ads → Sierra',
  settings: {},
  nodes: [
    { id: 'webhook', name: 'Webhook', type: 'n8n-nodes-base.webhook', typeVersion: 1, position: [250, 300], webhookId: 'meta-leads', parameters: { path: 'meta-leads', method: 'POST' } },
    { id: 'code', name: 'Extract Data', type: 'n8n-nodes-base.code', typeVersion: 1, position: [450, 300], parameters: { mode: 'runOnceForAllItems', code: CODIGO_EXTRAER_LEAD } },
    { id: 'telegram', name: 'Send Telegram', type: 'n8n-nodes-base.telegram', typeVersion: 1, position: [650, 300], parameters: { botToken, chatId, text: '📱 Lead N8n: {{ $node["Extract Data"].json[0].nombre }} | {{ $node["Extract Data"].json[0].telefono }}' } },
  ],
  connections: {
    Webhook: { main: [[{ node: 'Extract Data', type: 'main', index: 0 }]] },
    'Extract Data': { main: [[{ node: 'Send Telegram', type: 'main', index: 0 }]] },
  },
})

const ESTADOS = {
  activo:    { bg: 'rgba(16,185,129,0.15)',  color: 'var(--green)',  label: 'ACTIVO' },
  inactivo:  { bg: 'rgba(249,115,22,0.15)',  color: 'var(--accent)', label: 'INACTIVO' },
  pendiente: { bg: 'rgba(239,68,68,0.15)',   color: 'var(--red)',    label: 'PENDIENTE' },
  desconocido: { bg: 'rgba(100,116,139,0.15)', color: 'var(--text3)', label: '—' },
  cargando:  { bg: 'rgba(100,116,139,0.15)', color: 'var(--text3)',  label: '···' },
}
const estadoColor = (e) => ESTADOS[e] || ESTADOS.desconocido

export default function Flujos() {
  const [flujos, setFlujos] = useState(
    FLUJOS_TEMPLATE.map((f) => ({ ...f, estado: 'cargando', workflowId: null }))
  )
  const [msg, setMsg] = useState(null)
  const [creando, setCreando] = useState(false)
  const [testando, setTestando] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [showConfig, setShowConfig] = useState(false)
  const [telegram, setTelegram] = useState({ botToken: '', chatId: '' })

  const msgTimer = useRef(null)
  const showMsg = useCallback((tipo, texto, ms = 4000) => {
    // Un único temporizador: antes cada mensaje creaba el suyo y el primero en
    // vencer borraba el mensaje del segundo antes de tiempo.
    clearTimeout(msgTimer.current)
    setMsg({ tipo, texto })
    msgTimer.current = setTimeout(() => setMsg(null), ms)
  }, [])
  useEffect(() => () => clearTimeout(msgTimer.current), [])

  const cabeceras = useCallback((key) => ({ 'X-N8N-API-KEY': key }), [])

  const fetchN8nWorkflows = useCallback(async (key) => {
    if (!key || !n8nEstado.ok) return
    try {
      const data = await getJSON(`${N8N_BASE}/api/v1/workflows?limit=50`, { headers: cabeceras(key) })
      setFlujos(emparejar(FLUJOS_TEMPLATE, comoArray(data.data)))
    } catch (e) {
      // Antes el catch marcaba TODOS los flujos como 'pendiente', borrando
      // información buena por un parpadeo de red. Ahora se marcan como
      // desconocidos y se avisa.
      setFlujos((prev) => prev.map((f) => ({ ...f, estado: 'desconocido' })))
      showMsg('err', `No se pudo consultar n8n: ${e.message}`, 6000)
    }
  }, [cabeceras, showMsg])

  useEffect(() => {
    const savedKey = localStorage.getItem(LS_API_KEY) || ''
    const savedTg = localStorage.getItem(LS_TELEGRAM)
    if (savedTg) {
      try { setTelegram(JSON.parse(savedTg)) } catch { /* dato corrupto: se ignora */ }
    }
    if (savedKey && n8nEstado.ok) {
      setApiKey(savedKey)
      fetchN8nWorkflows(savedKey)
    } else {
      setFlujos((prev) => prev.map((f) => ({ ...f, estado: 'pendiente' })))
    }
  }, [fetchN8nWorkflows])

  const abrirN8n = () => N8N_BASE && window.open(N8N_BASE, '_blank', 'noopener,noreferrer')

  const copiar = async (texto, etiqueta) => {
    try {
      await navigator.clipboard.writeText(texto)
      showMsg('ok', `${etiqueta} copiado ✓`)
    } catch {
      showMsg('err', 'El navegador bloqueó el portapapeles')
    }
  }

  function guardarConfig() {
    localStorage.setItem(LS_API_KEY, apiKey)
    localStorage.setItem(LS_TELEGRAM, JSON.stringify(telegram))
    setShowConfig(false)
    if (apiKey) fetchN8nWorkflows(apiKey)
    showMsg('ok', 'Configuración guardada')
  }

  async function crearWorkflow() {
    if (!apiKey) { setShowConfig(true); return showMsg('err', 'Primero configura tu N8n API Key') }
    if (!telegram.botToken || !telegram.chatId) {
      setShowConfig(true)
      return showMsg('err', 'Falta el bot token y el chat ID de Telegram')
    }
    // Antes cada click creaba otro workflow idéntico: tres clicks = tres
    // mensajes de Telegram por cada lead.
    const yaExiste = flujos.find((f) => f.id === 'meta-leads')?.workflowId
    if (yaExiste) return showMsg('err', `Ese workflow ya existe en n8n (ID: ${yaExiste})`, 6000)

    setCreando(true)
    try {
      const data = await postJSON(`${N8N_BASE}/api/v1/workflows`, construirWorkflow(telegram), {
        headers: cabeceras(apiKey),
      })
      showMsg('ok', `Workflow "${data.name}" creado — ID: ${data.id}. Actívalo con el botón de la lista.`, 6000)
      fetchN8nWorkflows(apiKey)
    } catch (e) {
      showMsg('err', `No se pudo crear: ${e.message}`, 6000)
    } finally {
      setCreando(false)
    }
  }

  async function testWebhook() {
    setTestando(true)
    try {
      const r = await fetch(`${N8N_BASE}/webhook/meta-leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: `test_${Date.now()}`,
          field_data: [
            { name: 'nombre', values: ['Test Lead'] },
            { name: 'telefono', values: ['+51987654321'] },
          ],
        }),
      })
      if (r.ok) showMsg('ok', 'Test enviado — revisa Telegram', 5000)
      else showMsg('err', `Error ${r.status} — ¿el workflow está activo en n8n?`, 6000)
    } catch (e) {
      showMsg('err', `No se pudo conectar: ${e.message}`, 6000)
    } finally {
      setTestando(false)
    }
  }

  async function toggleWorkflow(flujo) {
    if (!apiKey || !flujo.workflowId) return
    const activar = flujo.estado !== 'activo'
    const previo = flujo.estado
    try {
      // La API v1 de n8n no permite cambiar `active` con un PATCH del workflow
      // (es de solo lectura): hay endpoints dedicados. El PATCH anterior
      // devolvía 200 sin activar nada y la UI decía "activado ✓".
      await postJSON(
        `${N8N_BASE}/api/v1/workflows/${flujo.workflowId}/${activar ? 'activate' : 'deactivate'}`,
        undefined,
        { headers: cabeceras(apiKey) }
      )
      setFlujos((prev) => prev.map((f) =>
        f.id === flujo.id ? { ...f, estado: activar ? 'activo' : 'inactivo' } : f
      ))
      showMsg('ok', `Workflow ${activar ? 'activado' : 'desactivado'} ✓`)
    } catch (e) {
      setFlujos((prev) => prev.map((f) => (f.id === flujo.id ? { ...f, estado: previo } : f)))
      showMsg('err', `No se pudo cambiar el estado: ${e.message}`, 6000)
    }
  }

  const activos = flujos.filter((f) => f.estado === 'activo').length
  const webhookUrl = N8N_BASE ? `${N8N_BASE}/webhook/meta-leads` : ''

  return (
    <div className="animate-in">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '32px', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h1 style={{ fontSize: '28px', fontWeight: 800, letterSpacing: '-0.5px' }}>Flujos N8n</h1>
          <p style={{ color: 'var(--text2)', marginTop: '4px', fontSize: '14px' }}>
            Automatizaciones conectadas al agente —{' '}
            <span style={{ color: activos > 0 ? 'var(--green)' : 'var(--red)', fontWeight: 700 }}>
              {activos}/{flujos.length} activos
            </span>
          </p>
        </div>
        <div style={{ display: 'flex', gap: '10px' }}>
          <button onClick={() => setShowConfig(!showConfig)} style={{
            padding: '10px 16px', background: 'var(--bg3)', border: '1px solid var(--border)',
            borderRadius: '8px', color: apiKey ? 'var(--green)' : 'var(--text2)',
            cursor: 'pointer', fontSize: '13px',
          }}>{apiKey ? '🔑 Configurado' : '🔑 Configurar'}</button>
          <button onClick={abrirN8n} disabled={!N8N_BASE} style={{
            padding: '10px 20px', background: 'var(--accent)', color: 'white', border: 'none',
            borderRadius: '8px', cursor: N8N_BASE ? 'pointer' : 'not-allowed',
            fontSize: '14px', fontWeight: 700, opacity: N8N_BASE ? 1 : 0.5,
          }}>Abrir N8n ↗</button>
        </div>
      </div>

      {!n8nEstado.ok && (
        <Card style={{ marginBottom: '16px', borderColor: 'var(--red)', background: 'rgba(239,68,68,0.08)' }}>
          <div style={{ color: 'var(--red)', fontSize: '14px', fontWeight: 700, marginBottom: '6px' }}>
            n8n no está configurado
          </div>
          <div style={{ color: 'var(--text2)', fontSize: '13px', lineHeight: 1.6 }}>{n8nEstado.motivo}</div>
        </Card>
      )}

      {showConfig && (
        <Card style={{ marginBottom: '16px', borderColor: 'rgba(249,115,22,0.4)' }}>
          <div style={{
            fontSize: '11px', color: 'var(--text3)', marginBottom: '12px',
            textTransform: 'uppercase', letterSpacing: '1px',
          }}>Credenciales (se guardan solo en este navegador)</div>

          {[
            { label: 'N8n API Key', value: apiKey, set: setApiKey, ph: 'Pega aquí tu API key de n8n' },
            { label: 'Telegram Bot Token', value: telegram.botToken, set: (v) => setTelegram((t) => ({ ...t, botToken: v })), ph: '123456789:AA…' },
            { label: 'Telegram Chat ID', value: telegram.chatId, set: (v) => setTelegram((t) => ({ ...t, chatId: v })), ph: '6128032318' },
          ].map((campo) => (
            <div key={campo.label} style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '11px', color: 'var(--text3)', display: 'block', marginBottom: '4px' }}>
                {campo.label}
              </label>
              <input
                type="password" value={campo.value} onChange={(e) => campo.set(e.target.value)}
                placeholder={campo.ph} autoComplete="off"
                style={{
                  width: '100%', padding: '10px 14px', background: 'var(--bg3)',
                  border: '1px solid var(--border)', borderRadius: '8px',
                  fontFamily: 'IBM Plex Mono, monospace', fontSize: '12px',
                  color: 'var(--text)', outline: 'none', boxSizing: 'border-box',
                }}
              />
            </div>
          ))}

          <button onClick={guardarConfig} style={{
            padding: '10px 18px', background: 'var(--accent)', color: 'white', border: 'none',
            borderRadius: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 700,
          }}>Guardar y conectar</button>

          <div style={{ fontSize: '11px', color: 'var(--text3)', marginTop: '10px', lineHeight: 1.6 }}>
            La API key se obtiene en N8n → Settings → API. Se guarda en localStorage de este
            navegador: cualquiera con acceso al equipo puede leerla.
          </div>
        </Card>
      )}

      {msg && (
        <div style={{
          padding: '12px 16px', borderRadius: '8px', marginBottom: '16px',
          background: msg.tipo === 'ok' ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)',
          border: `1px solid ${msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)'}`,
          color: msg.tipo === 'ok' ? 'var(--green)' : 'var(--red)',
          fontSize: '13px', fontFamily: 'IBM Plex Mono, monospace',
        }}>{msg.texto}</div>
      )}

      {webhookUrl && (
        <Card style={{ marginBottom: '24px', borderColor: 'rgba(249,115,22,0.3)' }}>
          <div style={{
            fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
            letterSpacing: '1px', marginBottom: '12px',
          }}>Webhook URL — usar en Meta Developers</div>
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <div style={{
              flex: 1, minWidth: '240px', padding: '10px 14px', background: 'var(--bg3)',
              border: '1px solid var(--border)', borderRadius: '8px',
              fontFamily: 'IBM Plex Mono, monospace', fontSize: '13px', color: 'var(--accent)',
              overflow: 'auto',
            }}>{webhookUrl}</div>
            <button onClick={() => copiar(webhookUrl, 'Webhook URL')} style={{
              padding: '10px 16px', background: 'var(--bg3)', border: '1px solid var(--border)',
              borderRadius: '8px', color: 'var(--text2)', cursor: 'pointer', fontSize: '13px',
            }}>Copiar</button>
          </div>
        </Card>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '12px', marginBottom: '24px' }}>
        <button onClick={crearWorkflow} disabled={creando || !n8nEstado.ok} style={{
          padding: '14px 20px', background: creando ? 'var(--bg3)' : 'rgba(249,115,22,0.15)',
          border: '1px solid rgba(249,115,22,0.4)', borderRadius: '10px',
          color: creando ? 'var(--text3)' : 'var(--accent)',
          cursor: creando || !n8nEstado.ok ? 'not-allowed' : 'pointer',
          fontSize: '13px', fontWeight: 700, opacity: n8nEstado.ok ? 1 : 0.5,
        }}>{creando ? '⏳ Creando…' : '⚡ Crear workflow Meta Leads'}</button>
        <button onClick={testWebhook} disabled={testando || !n8nEstado.ok} style={{
          padding: '14px 20px', background: testando ? 'var(--bg3)' : 'rgba(16,185,129,0.1)',
          border: '1px solid rgba(16,185,129,0.3)', borderRadius: '10px',
          color: testando ? 'var(--text3)' : 'var(--green)',
          cursor: testando || !n8nEstado.ok ? 'not-allowed' : 'pointer',
          fontSize: '13px', fontWeight: 700, opacity: n8nEstado.ok ? 1 : 0.5,
        }}>{testando ? '⏳ Enviando…' : '🧪 Test: enviar lead de prueba'}</button>
      </div>

      <div style={{ display: 'grid', gap: '12px', marginBottom: '24px' }}>
        {flujos.map((f) => {
          const est = estadoColor(f.estado)
          return (
            <Card key={f.id} style={{
              display: 'flex', justifyContent: 'space-between', alignItems: 'center',
              gap: '16px', flexWrap: 'wrap',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '16px', minWidth: 0 }}>
                <div style={{
                  width: '44px', height: '44px', borderRadius: '10px', flexShrink: 0,
                  background: 'rgba(249,115,22,0.1)', display: 'flex', alignItems: 'center',
                  justifyContent: 'center', fontSize: '20px', color: 'var(--accent)',
                }}>{f.icon}</div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: '15px' }}>{f.nombre}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text2)', marginTop: '2px' }}>{f.desc}</div>
                  <div style={{
                    fontSize: '11px', color: 'var(--text3)',
                    fontFamily: 'IBM Plex Mono, monospace', marginTop: '4px',
                  }}>
                    {f.nodos} nodos{f.workflowId && ` · ID: ${f.workflowId}`}
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <div style={{
                  padding: '4px 12px', borderRadius: '20px', fontSize: '11px',
                  fontFamily: 'IBM Plex Mono, monospace', fontWeight: 700,
                  background: est.bg, color: est.color,
                }}>{est.label}</div>
                {f.workflowId && (
                  <button onClick={() => toggleWorkflow(f)} style={{
                    padding: '6px 12px', borderRadius: '6px', cursor: 'pointer',
                    border: '1px solid var(--border)', background: 'var(--bg3)',
                    color: 'var(--text2)', fontSize: '11px',
                  }}>{f.estado === 'activo' ? 'Pausar' : 'Activar'}</button>
                )}
              </div>
            </Card>
          )
        })}
      </div>

      <Card>
        <div style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase',
          letterSpacing: '1px', marginBottom: '16px',
        }}>Cómo conectar Meta → Sierra</div>
        {[
          'Configura tu N8n API Key y las credenciales de Telegram (botón 🔑)',
          'Click "Crear workflow Meta Leads" — se crea en n8n desactivado',
          'Actívalo con el botón "Activar" de la lista de arriba',
          'Haz "Test: enviar lead de prueba" — deberías ver el mensaje en Telegram',
          'En Meta Developers → WhatsApp → Configuration → pega el webhook URL',
          'Usa como Verify Token el mismo valor que configuraste en el nodo Webhook de n8n',
        ].map((texto, i, arr) => (
          <div key={i} style={{
            display: 'flex', gap: '16px', alignItems: 'flex-start', padding: '12px 0',
            borderBottom: i < arr.length - 1 ? '1px solid var(--border)' : 'none',
          }}>
            <div style={{
              minWidth: '28px', height: '28px', borderRadius: '6px',
              background: 'rgba(249,115,22,0.15)', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: '11px',
              fontFamily: 'IBM Plex Mono, monospace', color: 'var(--accent)', fontWeight: 700,
            }}>{String(i + 1).padStart(2, '0')}</div>
            <div style={{ fontSize: '13px', color: 'var(--text2)', lineHeight: 1.5, paddingTop: '4px' }}>
              {texto}
            </div>
          </div>
        ))}
      </Card>
    </div>
  )
}
