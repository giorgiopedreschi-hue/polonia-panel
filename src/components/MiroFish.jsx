import { useState } from 'react'
import {
  colorScore, fondoScore, etiquetaScore, tieneScore,
  scoreEsAmbiguo, margenScore, AGENTES_POR_DEFECTO,
} from '../lib/scoring'

// Estos dos componentes se usaban en Campanas.jsx pero sus definiciones se
// perdieron en el commit 6bbac0c ("nuevo diseño v2"), que borró los archivos
// .bak donde vivían. Quedaron los usos sin la declaración, así que el tab
// Campañas lanzaba `ReferenceError: ScoreBadge is not defined` en cuanto había
// una campaña. Recuperados de 13b8624:src/components/Campanas.jsx.bak.

export function ScoreBadge({ score, veredicto, agentes }) {
  if (!tieneScore(score)) return null

  const color = colorScore(score)
  const ambiguo = scoreEsAmbiguo(score, agentes)
  // El arco del círculo: r=15 → circunferencia ≈ 94.
  const arco = (Math.max(0, Math.min(100, score)) / 100) * 94

  return (
    <div style={{
      background: fondoScore(score), border: `1px solid ${color}`, borderRadius: '8px',
      padding: '6px 12px', display: 'flex', alignItems: 'center', gap: '8px',
    }}>
      <div style={{ position: 'relative', width: '36px', height: '36px' }}>
        <svg width="36" height="36" viewBox="0 0 36 36">
          <circle cx="18" cy="18" r="15" fill="none" stroke="var(--border)" strokeWidth="3" />
          <circle
            cx="18" cy="18" r="15" fill="none" stroke={color} strokeWidth="3"
            strokeDasharray={`${arco} 94`} strokeLinecap="round"
            transform="rotate(-90 18 18)"
          />
        </svg>
        <span style={{
          position: 'absolute', inset: 0, display: 'flex', alignItems: 'center',
          justifyContent: 'center', fontSize: '9px', fontWeight: 700, color,
        }}>{score}</span>
      </div>
      <div>
        <div style={{ fontSize: '11px', fontWeight: 700, color }}>
          {veredicto || etiquetaScore(score)}
        </div>
        <div style={{ fontSize: '10px', color: 'var(--text3)' }}>
          MiroFish{ambiguo ? ' · en el límite' : ''}
        </div>
      </div>
    </div>
  )
}

export function SimulacionDetalle({ sim }) {
  const [abierto, setAbierto] = useState(false)
  if (!sim) return null

  const campos = [
    ['FORTALEZA', sim.fortaleza_principal],
    ['OBJECIÓN PRINCIPAL', sim.objecion_principal],
    ['MEJORA COPY', sim.recomendacion_copy],
    ['MEJORA CTA', sim.recomendacion_cta],
  ].filter(([, valor]) => valor)

  const ctr = sim.tasa_click_estimada
  const positivos = sim.leads_positivos
  const negativos = sim.leads_negativos
  // El backend informa cuántos agentes corrieron; si no lo manda, asumimos el
  // panel clásico de 6 en vez de fingir una precisión que no tenemos.
  const agentes = Number.isFinite(sim.agentes) ? sim.agentes : AGENTES_POR_DEFECTO

  return (
    <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'center',
        marginBottom: abierto ? '12px' : 0,
      }}>
        <span style={{
          fontSize: '11px', color: 'var(--text3)', textTransform: 'uppercase', letterSpacing: '1px',
        }}>Simulación MiroFish</span>
        <button onClick={() => setAbierto(!abierto)} style={{
          fontSize: '11px', color: 'var(--accent)', background: 'none', border: 'none',
          cursor: 'pointer', fontWeight: 700,
        }}>
          {abierto ? '▲ Ocultar' : '▼ Ver detalle'}
        </button>
      </div>

      {abierto && (
        <div>
          {campos.length > 0 && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', marginBottom: '12px' }}>
              {campos.map(([etiqueta, valor]) => (
                <div key={etiqueta} style={{ background: 'var(--bg3)', borderRadius: '8px', padding: '10px 12px' }}>
                  <div style={{ fontSize: '10px', color: 'var(--text3)', marginBottom: '3px' }}>{etiqueta}</div>
                  <div style={{ fontSize: '12px', color: 'var(--text)' }}>{valor}</div>
                </div>
              ))}
            </div>
          )}

          {sim.razon_veredicto && (
            <div style={{
              background: 'var(--bg3)', borderRadius: '8px', padding: '10px 12px',
              fontSize: '12px', color: 'var(--text2)', fontStyle: 'italic',
            }}>{sim.razon_veredicto}</div>
          )}

          <div style={{ display: 'flex', gap: '16px', marginTop: '8px', flexWrap: 'wrap' }}>
            {Number.isFinite(ctr) && (
              <span style={{ fontSize: '11px', color: 'var(--text3)' }}>
                CTR estimado: <b style={{ color: 'var(--text)' }}>{ctr}%</b>
              </span>
            )}
            {Number.isFinite(positivos) && (
              <span style={{ fontSize: '11px', color: 'var(--text3)' }}>
                Positivos: <b style={{ color: 'var(--green)' }}>{positivos}</b>
              </span>
            )}
            {Number.isFinite(negativos) && (
              <span style={{ fontSize: '11px', color: 'var(--text3)' }}>
                Negativos: <b style={{ color: 'var(--red)' }}>{negativos}</b>
              </span>
            )}
          </div>

          <div style={{ fontSize: '10px', color: 'var(--text3)', marginTop: '10px', lineHeight: 1.5 }}>
            Estimación de {agentes} agentes simulados (±{margenScore(agentes)} pts).
            No incluye costo real: sin CPM de Meta no se puede predecir CPA.
          </div>
        </div>
      )}
    </div>
  )
}
