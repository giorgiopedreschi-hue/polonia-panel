#!/usr/bin/env node
// Genera los dos workflows de n8n a partir de la lógica de lib/mapeo.mjs.
//
// Los nodos Code de n8n no pueden importar módulos del repositorio, así que el
// código se incrusta. Generarlo en vez de copiarlo a mano garantiza que lo que
// corre en n8n es exactamente lo que pasan las pruebas: si alguien cambia
// mapeo.mjs y no regenera, `npm run mensajes:verificar` lo detecta.
//
//   node integraciones/mensajes/construir.mjs            → escribe los JSON
//   node integraciones/mensajes/construir.mjs --verificar → falla si están desfasados

import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const AQUI = dirname(fileURLToPath(import.meta.url))
const SALIDA = join(AQUI, 'n8n')

/** El cuerpo de mapeo.mjs sin los `export`, listo para un nodo Code. */
function logicaIncrustada() {
  const fuente = readFileSync(join(AQUI, 'lib', 'mapeo.mjs'), 'utf8')
  return fuente
    .replace(/^export function /gm, 'function ')
    .replace(/^export const /gm, 'const ')
    .trim()
}

const LOGICA = logicaIncrustada()

// ── Workflow 1: POST /enviar ──────────────────────────────────────────────────

const CODIGO_VALIDAR = `${LOGICA}

// --- nodo: validar la petición ---
const req = $input.first().json;
const resultado = validarEnvio({
  cabeceras: req.headers,
  cuerpo: req.body,
  tokenEsperado: $env.MENSAJES_ENVIO_TOKEN,
});

if (!resultado.ok) {
  return [{ json: { _rechazado: true, estado: resultado.estado, cuerpo: { ok: false, error: resultado.error } } }];
}

return [{ json: {
  _rechazado: false,
  to: resultado.to,
  text: resultado.text,
  cuerpoApi: cuerpoCloudApi(resultado.to, resultado.text),
} }];`

const CODIGO_RESPONDER = `${LOGICA}

// --- nodo: traducir la respuesta de la Cloud API al contrato de Xioon ---
const api = $input.first().json;
const r = respuestaEnvio(api);
return [{ json: { _estado: r.estado, ...r.cuerpo } }];`

const workflowEnviar = {
  name: 'Polonia · POST /enviar (WhatsApp)',
  settings: { executionOrder: 'v1' },
  nodes: [
    {
      id: 'webhook', name: 'Webhook /enviar', type: 'n8n-nodes-base.webhook',
      typeVersion: 2, position: [0, 0], webhookId: 'polonia-enviar',
      parameters: {
        httpMethod: 'POST', path: 'enviar', responseMode: 'responseNode',
        options: { rawBody: false },
      },
    },
    {
      id: 'validar', name: 'Validar token y payload', type: 'n8n-nodes-base.code',
      typeVersion: 2, position: [220, 0],
      parameters: { mode: 'runOnceForEachItem', jsCode: CODIGO_VALIDAR },
    },
    {
      id: 'ruta', name: '¿Aceptada?', type: 'n8n-nodes-base.if',
      typeVersion: 2, position: [440, 0],
      parameters: {
        conditions: {
          options: { caseSensitive: true, version: 2 },
          combinator: 'and',
          conditions: [{
            operator: { type: 'boolean', operation: 'false' },
            leftValue: '={{ $json._rechazado }}',
            rightValue: '',
          }],
        },
      },
    },
    {
      id: 'enviarApi', name: 'WhatsApp Cloud API', type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4, position: [660, -100],
      parameters: {
        method: 'POST',
        url: '=https://graph.facebook.com/v21.0/{{ $env.XIOON_PHONE_NUMBER_ID }}/messages',
        sendHeaders: true,
        headerParameters: { parameters: [
          { name: 'Authorization', value: '=Bearer {{ $env.WHATSAPP_TOKEN }}' },
        ] },
        sendBody: true, specifyBody: 'json',
        jsonBody: '={{ JSON.stringify($json.cuerpoApi) }}',
        // Un 4xx de Meta trae el motivo en el cuerpo; sin esto n8n lo tira y
        // el panel de Xioon recibe un error vacío.
        options: { response: { response: { neverError: true, responseFormat: 'json' } } },
      },
    },
    {
      id: 'traducir', name: 'Traducir respuesta', type: 'n8n-nodes-base.code',
      typeVersion: 2, position: [880, -100],
      parameters: { mode: 'runOnceForEachItem', jsCode: CODIGO_RESPONDER },
    },
    {
      id: 'respOk', name: 'Responder a Xioon', type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1, position: [1100, -100],
      parameters: {
        respondWith: 'json',
        responseCode: '={{ $json._estado }}',
        responseBody: '={{ JSON.stringify({ ok: $json.ok, id: $json.id, error: $json.error, codigo: $json.codigo }) }}',
      },
    },
    {
      id: 'respError', name: 'Responder rechazo', type: 'n8n-nodes-base.respondToWebhook',
      typeVersion: 1, position: [660, 120],
      parameters: {
        respondWith: 'json',
        responseCode: '={{ $json.estado }}',
        responseBody: '={{ JSON.stringify($json.cuerpo) }}',
      },
    },
  ],
  connections: {
    'Webhook /enviar': { main: [[{ node: 'Validar token y payload', type: 'main', index: 0 }]] },
    'Validar token y payload': { main: [[{ node: '¿Aceptada?', type: 'main', index: 0 }]] },
    '¿Aceptada?': {
      main: [
        [{ node: 'WhatsApp Cloud API', type: 'main', index: 0 }],
        [{ node: 'Responder rechazo', type: 'main', index: 0 }],
      ],
    },
    'WhatsApp Cloud API': { main: [[{ node: 'Traducir respuesta', type: 'main', index: 0 }]] },
    'Traducir respuesta': { main: [[{ node: 'Responder a Xioon', type: 'main', index: 0 }]] },
  },
}

// ── Workflow 2: rama de entrantes hacia el panel de Xioon ─────────────────────

const CODIGO_EXTRAER = `${LOGICA}

// --- nodo: extraer los mensajes de texto del número de Grupo Xioon ---
// Devuelve un item por mensaje, o ninguno si el webhook era un acuse de
// entrega, un mensaje no-texto o de otro cliente. Devolver [] NO es un error:
// significa "esto no va al panel".
const entrantes = extraerEntrantes($input.first().json.body ?? $input.first().json, $env.XIOON_PHONE_NUMBER_ID);
return entrantes.map((e) => ({ json: e }));`

const workflowEntrante = {
  name: 'Polonia · Entrantes → panel Xioon (rama)',
  settings: { executionOrder: 'v1' },
  nodes: [
    {
      id: 'disparador', name: 'DISPARADOR — sustituir', type: 'n8n-nodes-base.webhook',
      typeVersion: 2, position: [0, 0], webhookId: 'xioon-entrante-prueba',
      parameters: { httpMethod: 'POST', path: 'entrante-prueba', options: {} },
      notes: 'Solo para importar y probar suelto. En producción esta rama se '
        + 'engancha al nodo que YA recibe el webhook de Meta en el workflow '
        + '"Meta → Sierra v4.0". No sustituyas ese nodo: añade una segunda '
        + 'conexión desde su salida.',
    },
    {
      id: 'extraer', name: 'Extraer mensajes de Xioon', type: 'n8n-nodes-base.code',
      typeVersion: 2, position: [220, 0],
      parameters: { mode: 'runOnceForAllItems', jsCode: CODIGO_EXTRAER },
    },
    {
      id: 'reenviar', name: 'POST panel Xioon', type: 'n8n-nodes-base.httpRequest',
      typeVersion: 4, position: [440, 0],
      parameters: {
        method: 'POST',
        url: '={{ $env.XIOON_PANEL_URL }}/api/entrante',
        sendHeaders: true,
        headerParameters: { parameters: [
          { name: 'Authorization', value: '=Bearer {{ $env.XIOON_PANEL_TOKEN }}' },
        ] },
        sendBody: true, specifyBody: 'json',
        jsonBody: '={{ JSON.stringify({ canal: $json.canal, tel: $json.tel, texto: $json.texto, nombre: $json.nombre }) }}',
        options: { response: { response: { neverError: true } }, timeout: 10000 },
      },
      // Si el panel de Xioon está caído, la rama NO debe tumbar la ejecución:
      // Sierra tiene que seguir respondiendo igual.
      onError: 'continueRegularOutput',
      retryOnFail: true,
      maxTries: 3,
      waitBetweenTries: 2000,
    },
  ],
  connections: {
    'DISPARADOR — sustituir': { main: [[{ node: 'Extraer mensajes de Xioon', type: 'main', index: 0 }]] },
    'Extraer mensajes de Xioon': { main: [[{ node: 'POST panel Xioon', type: 'main', index: 0 }]] },
  },
}

// ── Escribir / verificar ──────────────────────────────────────────────────────

const archivos = [
  ['polonia-enviar.json', workflowEnviar],
  ['polonia-entrantes-xioon.json', workflowEntrante],
]

const verificar = process.argv.includes('--verificar')
let desfasado = false

for (const [nombre, wf] of archivos) {
  const ruta = join(SALIDA, nombre)
  const texto = JSON.stringify(wf, null, 2) + '\n'
  if (verificar) {
    let actual = ''
    try { actual = readFileSync(ruta, 'utf8') } catch { /* no existe */ }
    if (actual !== texto) {
      console.error(`✗ ${nombre} está desfasado respecto a lib/mapeo.mjs`)
      desfasado = true
    } else {
      console.log(`✓ ${nombre} al día`)
    }
  } else {
    writeFileSync(ruta, texto)
    console.log(`✓ ${nombre} (${(texto.length / 1024).toFixed(1)} kB)`)
  }
}

if (verificar && desfasado) {
  console.error('\nRegenera con: npm run mensajes:construir')
  process.exit(1)
}
