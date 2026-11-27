#!/usr/bin/env node
// Ejecuta el código de los nodos Code tal como está dentro de los workflows
// generados, con datos de prueba y sin tocar Meta ni el panel de Xioon.
//
// Esto comprueba lo que las pruebas de lib/ no pueden: que el código INCRUSTADO
// en el JSON sea JavaScript válido y se comporte igual. Si el generador rompe
// el incrustado (un `export` mal quitado, por ejemplo), aquí se ve.
//
//   node integraciones/mensajes/probar-local.mjs

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'

const AQUI = dirname(fileURLToPath(import.meta.url))
const leer = (f) => JSON.parse(readFileSync(join(AQUI, 'n8n', f), 'utf8'))

const TOKEN = 'token-de-prueba'
const XIOON_PHONE_ID = '109876543210987'

/** Corre el jsCode de un nodo con los globals que n8n inyecta. */
function correrNodo(workflow, nombreNodo, { items, env }) {
  const nodo = workflow.nodes.find((n) => n.name === nombreNodo)
  assert.ok(nodo, `nodo "${nombreNodo}" no encontrado`)
  const jsCode = nodo.parameters.jsCode
  assert.ok(jsCode, `nodo "${nombreNodo}" sin jsCode`)

  const $input = {
    first: () => items[0],
    all: () => items,
  }
  const fn = new Function('$input', '$env', `${jsCode}`)
  return fn($input, env)
}

const wfEnviar = leer('polonia-enviar.json')
const wfEntrante = leer('polonia-entrantes-xioon.json')
const env = {
  MENSAJES_ENVIO_TOKEN: TOKEN,
  XIOON_PHONE_NUMBER_ID: XIOON_PHONE_ID,
  XIOON_PANEL_URL: 'http://127.0.0.1:8670',
  XIOON_PANEL_TOKEN: 'token-panel',
}

console.log('── POST /enviar ──────────────────────────────────')

// 1. Petición válida
let out = correrNodo(wfEnviar, 'Validar token y payload', {
  env,
  items: [{ json: { headers: { authorization: `Bearer ${TOKEN}` }, body: { to: '+51 999 888 777', text: 'Hola' } } }],
})
assert.equal(out[0].json._rechazado, false)
assert.equal(out[0].json.to, '51999888777', 'normaliza el teléfono')
assert.equal(out[0].json.cuerpoApi.messaging_product, 'whatsapp')
assert.equal(out[0].json.cuerpoApi.text.body, 'Hola')
console.log('  ✓ petición válida → cuerpo para la Cloud API')
console.log('    ' + JSON.stringify(out[0].json.cuerpoApi))

// 2. Token malo → 401
out = correrNodo(wfEnviar, 'Validar token y payload', {
  env,
  items: [{ json: { headers: { authorization: 'Bearer equivocado' }, body: { to: '51999888777', text: 'x' } } }],
})
assert.equal(out[0].json._rechazado, true)
assert.equal(out[0].json.estado, 401)
console.log('  ✓ token inválido → 401 ' + JSON.stringify(out[0].json.cuerpo))

// 3. Payload malo → 400
out = correrNodo(wfEnviar, 'Validar token y payload', {
  env,
  items: [{ json: { headers: { authorization: `Bearer ${TOKEN}` }, body: { to: '123', text: 'x' } } }],
})
assert.equal(out[0].json.estado, 400)
console.log('  ✓ teléfono inválido → 400 ' + JSON.stringify(out[0].json.cuerpo))

// 4. Respuesta de la Cloud API → contrato de Xioon
out = correrNodo(wfEnviar, 'Traducir respuesta', {
  env,
  items: [{ json: { messages: [{ id: 'wamid.HBgLNTE5OTk4ODg3Nzc=' }] } }],
})
assert.equal(out[0].json._estado, 200)
assert.equal(out[0].json.ok, true)
assert.equal(out[0].json.id, 'wamid.HBgLNTE5OTk4ODg3Nzc=')
console.log('  ✓ éxito → ' + JSON.stringify({ ok: out[0].json.ok, id: out[0].json.id }))

// 5. Error de Meta devuelto con HTTP 200
out = correrNodo(wfEnviar, 'Traducir respuesta', {
  env,
  items: [{ json: { error: { message: 'Recipient phone number not in allowed list', code: 131030 } } }],
})
assert.equal(out[0].json._estado, 502)
assert.equal(out[0].json.ok, false)
assert.equal(out[0].json.codigo, 131030)
console.log('  ✓ error de Meta → ' + JSON.stringify({ ok: out[0].json.ok, codigo: out[0].json.codigo }))

console.log('\n── Entrantes → panel de Xioon ────────────────────')

const webhookMeta = {
  body: {
    object: 'whatsapp_business_account',
    entry: [{
      changes: [{
        field: 'messages',
        value: {
          metadata: { display_phone_number: '15550783881', phone_number_id: XIOON_PHONE_ID },
          contacts: [{ profile: { name: 'Giorgio P' }, wa_id: '51999888777' }],
          messages: [{ from: '51999888777', id: 'wamid.ABC', type: 'text', text: { body: 'Quiero info del plan' } }],
        },
      }],
    }],
  },
}

out = correrNodo(wfEntrante, 'Extraer mensajes de Xioon', { env, items: [{ json: webhookMeta }] })
assert.equal(out.length, 1)
assert.deepEqual(out[0].json, {
  canal: 'whatsapp', tel: '51999888777', texto: 'Quiero info del plan', nombre: 'Giorgio P',
})
console.log('  ✓ mensaje de texto → ' + JSON.stringify(out[0].json))

// Acuse de entrega: NO se reenvía
const acuse = { body: { entry: [{ changes: [{ field: 'messages', value: {
  metadata: { phone_number_id: XIOON_PHONE_ID },
  statuses: [{ id: 'wamid.ABC', status: 'delivered' }],
} }] }] } }
out = correrNodo(wfEntrante, 'Extraer mensajes de Xioon', { env, items: [{ json: acuse }] })
assert.equal(out.length, 0)
console.log('  ✓ acuse de entrega → no se reenvía (0 items)')

// Otro cliente de Polonia: NO se reenvía
const otroCliente = JSON.parse(JSON.stringify(webhookMeta))
otroCliente.body.entry[0].changes[0].value.metadata.phone_number_id = '555000111222333'
out = correrNodo(wfEntrante, 'Extraer mensajes de Xioon', { env, items: [{ json: otroCliente }] })
assert.equal(out.length, 0)
console.log('  ✓ otro número de negocio → no se reenvía (0 items)')

// Payload roto: devuelve 0 items en vez de lanzar, para no cortar a Sierra
out = correrNodo(wfEntrante, 'Extraer mensajes de Xioon', { env, items: [{ json: { body: null } }] })
assert.equal(out.length, 0)
console.log('  ✓ payload roto → 0 items, sin excepción (Sierra sigue)')

console.log('\n✓ El código incrustado en los workflows corre y cumple el contrato.')
console.log('  Nada de esto tocó Meta ni el panel de Xioon.')
