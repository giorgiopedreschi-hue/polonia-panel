// Guardia contra desfase: la lógica vive en lib/mapeo.mjs pero el código que
// de verdad corre está incrustado en los JSON de n8n. Si alguien cambia la
// lógica y no regenera, o si el generador rompe el incrustado, esto falla.
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const BASE = 'integraciones/mensajes'

// 1. Los JSON están al día respecto a lib/mapeo.mjs.
execFileSync('node', [`${BASE}/construir.mjs`, '--verificar'], { stdio: 'pipe' })

// 2. El código incrustado es JavaScript válido y cumple el contrato.
execFileSync('node', [`${BASE}/probar-local.mjs`], { stdio: 'pipe' })

// 3. Estructura de los workflows: lo que n8n necesita para importarlos.
for (const archivo of ['polonia-enviar.json', 'polonia-entrantes-xioon.json']) {
  const wf = JSON.parse(readFileSync(`${BASE}/n8n/${archivo}`, 'utf8'))
  assert.ok(wf.name, `${archivo}: tiene nombre`)
  assert.ok(Array.isArray(wf.nodes) && wf.nodes.length > 0, `${archivo}: tiene nodos`)
  assert.ok(wf.connections, `${archivo}: tiene conexiones`)
  // `active` no va en el JSON: la API v1 de n8n lo rechaza al importar.
  assert.equal('active' in wf, false, `${archivo}: sin campo active`)

  // Cada nodo referenciado en connections debe existir.
  const nombres = new Set(wf.nodes.map((n) => n.name))
  for (const [origen, salidas] of Object.entries(wf.connections)) {
    assert.ok(nombres.has(origen), `${archivo}: origen "${origen}" existe`)
    for (const rama of salidas.main || []) {
      for (const destino of rama || []) {
        assert.ok(nombres.has(destino.node), `${archivo}: destino "${destino.node}" existe`)
      }
    }
  }
}

// 4. Ningún secreto incrustado: todo va por $env.
for (const archivo of ['polonia-enviar.json', 'polonia-entrantes-xioon.json']) {
  const texto = readFileSync(`${BASE}/n8n/${archivo}`, 'utf8')
  for (const variable of ['MENSAJES_ENVIO_TOKEN', 'XIOON_PANEL_TOKEN', 'WHATSAPP_TOKEN', 'XIOON_PHONE_NUMBER_ID', 'XIOON_PANEL_URL']) {
    if (texto.includes(variable)) {
      assert.match(texto, new RegExp(`\\$env\\.${variable}`), `${archivo}: ${variable} se lee de $env`)
    }
  }
  // Nada que parezca un token de Meta o un cfat_ de Cloudflare.
  assert.doesNotMatch(texto, /EAA[A-Za-z0-9]{20,}/, `${archivo}: sin token de Meta incrustado`)
  assert.doesNotMatch(texto, /cfat_[A-Za-z0-9]{20,}/, `${archivo}: sin token de Cloudflare incrustado`)
  assert.doesNotMatch(texto, /sk-or-v1-[a-f0-9]{20,}/, `${archivo}: sin key de OpenRouter incrustada`)
}

console.log('✓ workflows: al día, ejecutables, bien conectados y sin secretos')
