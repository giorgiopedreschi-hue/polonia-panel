import { emparejar } from '../src/lib/n8n.js'
import assert from 'node:assert/strict'

const PLANTILLAS = [
  { id: 'meta-leads',   n8nName: 'Meta Lead Ads' },
  { id: 'meta-sierra',  n8nName: 'Meta Sierra' },
  { id: 'score-alert',  n8nName: 'Score Alto' },
  { id: 'daily-report', n8nName: 'Reporte Diario' },
]

const WORKFLOWS = [
  { id: 'wf1', name: 'Meta Lead Ads → Sierra', active: true },
  { id: 'wf2', name: 'Meta → Sierra v4.0',     active: false },
  { id: 'wf3', name: 'Score Alto → Telegram',  active: true },
]

const r = emparejar(PLANTILLAS, WORKFLOWS)
const porId = Object.fromEntries(r.map((f) => [f.id, f]))

// El bug original: ambas plantillas "Meta …" se reducían a la palabra "meta" y
// hacían match con el MISMO workflow (wf1). Pausar una apagaba la otra.
assert.equal(porId['meta-leads'].workflowId, 'wf1', 'Meta Lead Ads → wf1')
assert.equal(porId['meta-sierra'].workflowId, 'wf2', 'Meta Sierra → wf2 (no wf1)')
assert.notEqual(
  porId['meta-leads'].workflowId,
  porId['meta-sierra'].workflowId,
  'dos plantillas nunca comparten workflow',
)

// Estados derivados del flag `active` real.
assert.equal(porId['meta-leads'].estado, 'activo')
assert.equal(porId['meta-sierra'].estado, 'inactivo')
assert.equal(porId['score-alert'].estado, 'activo')

// Sin workflow correspondiente → pendiente, sin id.
assert.equal(porId['daily-report'].estado, 'pendiente')
assert.equal(porId['daily-report'].workflowId, null)

// Entradas degeneradas no deben reventar.
assert.equal(emparejar(PLANTILLAS, undefined).every((f) => f.estado === 'pendiente'), true)
assert.equal(emparejar(PLANTILLAS, [{ id: 'x', name: null }])[0].estado, 'pendiente')

console.log('✓ emparejar: 9/9 aserciones OK')
