import { promedioScore, nivelScore, colorScore, etiquetaScore, scoreEsAmbiguo, tieneScore } from '../src/lib/scoring.js'
import assert from 'node:assert/strict'

// El bug original: (b.score || 0) contaba los null como cero y hundía el promedio.
assert.equal(promedioScore([80, 90, null, null]), 85, 'ignora nulls (antes daba 43)')
assert.equal(promedioScore([null, undefined]), null, 'sin datos → null, no 0')
assert.equal(promedioScore([]), null)
assert.equal(promedioScore([0, 100]), 50)
assert.equal(promedioScore([70, NaN]), 70, 'descarta NaN')

// Umbrales unificados: un mismo score se lee igual en todo el panel.
assert.equal(nivelScore(85), 'alto')
assert.equal(nivelScore(65), 'medio')
assert.equal(nivelScore(30), 'bajo')
assert.equal(nivelScore(null), 'sin_dato')
assert.equal(colorScore(null), 'var(--text3)', 'sin score no se pinta de rojo')
assert.equal(etiquetaScore(85), 'LANZAR')

assert.equal(tieneScore(0), true, '0 es un score válido')
assert.equal(tieneScore(null), false)

// n=6 → resolución ~17 pts: marcar cuando la decisión es ruido.
assert.equal(scoreEsAmbiguo(71), true, '71 está pegado al corte de 70')
assert.equal(scoreEsAmbiguo(95), false)

console.log('✓ scoring: 15/15 aserciones OK')
