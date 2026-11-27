// Fuente única de verdad para interpretar los scores 0-100.
//
// Antes cada componente inventaba sus propios cortes (Dashboard usaba 80/50 para
// leads y 70 para el promedio, Analytics 60/40, MiroFish 70/50), así que un lead
// de 65 se pintaba distinto según la pestaña. Todo pasa ahora por aquí.
//
// OJO: 70 y 50 vienen del ScoreBadge original de MiroFish. Son provisionales —
// no están calibrados contra resultados reales de Meta. En cuanto haya CTR/CPA
// medidos hay que recalcularlos con datos propios.
export const CORTES = { alto: 70, medio: 50 }

/** true solo para un número utilizable; descarta null, undefined y NaN. */
export function tieneScore(score) {
  return typeof score === 'number' && Number.isFinite(score)
}

export function nivelScore(score) {
  if (!tieneScore(score)) return 'sin_dato'
  if (score >= CORTES.alto) return 'alto'
  if (score >= CORTES.medio) return 'medio'
  return 'bajo'
}

const PALETA = {
  alto:     { color: 'var(--green)',  fondo: 'rgba(16,185,129,0.12)' },
  medio:    { color: 'var(--accent)', fondo: 'rgba(249,115,22,0.12)' },
  bajo:     { color: 'var(--red)',    fondo: 'rgba(239,68,68,0.12)' },
  sin_dato: { color: 'var(--text3)',  fondo: 'rgba(100,116,139,0.12)' },
}

export const colorScore = (score) => PALETA[nivelScore(score)].color
export const fondoScore  = (score) => PALETA[nivelScore(score)].fondo

/** Etiqueta corta para el badge de una simulación MiroFish. */
export function etiquetaScore(score) {
  return { alto: 'LANZAR', medio: 'AJUSTAR', bajo: 'NO LANZAR', sin_dato: 'SIN DATO' }[
    nivelScore(score)
  ]
}

/** Frase para el mensaje que se muestra al terminar una simulación. */
export function veredictoScore(score) {
  return {
    alto:     '🟢 Lista para lanzar',
    medio:    '🟡 Ajustar antes de lanzar',
    bajo:     '🔴 Necesita cambios',
    sin_dato: '⚪ Sin veredicto',
  }[nivelScore(score)]
}

/**
 * Promedio que ignora los valores sin score en lugar de contarlos como cero.
 * Antes `reduce((a, b) => a + (b.score || 0)) / length` hundía el promedio a la
 * mitad cuando la mitad de los leads todavía no estaba puntuada.
 * Devuelve `null` si no hay ni un valor válido — no 0, que se leería como
 * "todos malísimos" en vez de "todavía no hay datos".
 */
export function promedioScore(valores) {
  const validos = (valores || []).filter(tieneScore)
  if (validos.length === 0) return null
  return Math.round(validos.reduce((a, b) => a + b, 0) / validos.length)
}

/**
 * Precisión real del score según cuántos agentes lo produjeron.
 *
 * Con un panel de 6, la resolución efectiva es ~100/6 ≈ 17 puntos: un 68 y un
 * 71 son el mismo resultado aunque uno cruce el corte de 70 y el otro no. Con
 * 100 agentes baja a ~1 punto y el número por fin significa algo.
 *
 * Por eso el margen se calcula desde el tamaño real del panel en vez de estar
 * fijo: si subes los agentes, la advertencia de "está en el límite" debe
 * volverse más exigente sola.
 */
export const AGENTES_POR_DEFECTO = 6

export function margenScore(agentes = AGENTES_POR_DEFECTO) {
  const n = Number.isFinite(agentes) && agentes > 0 ? agentes : AGENTES_POR_DEFECTO
  return Math.max(1, Math.round(100 / n / 2))
}

/** true si el score cae tan cerca de un corte que la decisión es ruido. */
export function scoreEsAmbiguo(score, agentes = AGENTES_POR_DEFECTO) {
  if (!tieneScore(score)) return false
  const margen = margenScore(agentes)
  return Object.values(CORTES).some((corte) => Math.abs(score - corte) <= margen)
}
