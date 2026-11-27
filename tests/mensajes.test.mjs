import assert from 'node:assert/strict'
import {
  tokenValido, leerBearer, normalizarTelefono, validarEnvio,
  cuerpoCloudApi, respuestaEnvio, extraerEntrantes,
} from '../integraciones/mensajes/lib/mapeo.mjs'

const TOKEN = 'secreto-de-prueba-123'
const XIOON_PHONE_ID = '109876543210987'

// ── Autenticación ────────────────────────────────────────────────────────────
assert.equal(leerBearer({ authorization: `Bearer ${TOKEN}` }), TOKEN)
assert.equal(leerBearer({ Authorization: `bearer ${TOKEN}` }), TOKEN, 'case-insensitive')
assert.equal(leerBearer({ authorization: `  Bearer   ${TOKEN}  ` }), TOKEN, 'tolera espacios')
assert.equal(leerBearer({}), '')
assert.equal(leerBearer({ authorization: TOKEN }), '', 'sin el prefijo Bearer no vale')

assert.equal(tokenValido(TOKEN, TOKEN), true)
assert.equal(tokenValido('otro', TOKEN), false)
assert.equal(tokenValido('', ''), false, 'un token vacío nunca valida')
assert.equal(tokenValido(TOKEN, ''), false, 'sin token configurado se rechaza todo')

// ── Teléfonos ────────────────────────────────────────────────────────────────
assert.equal(normalizarTelefono('+51 999 888 777'), '51999888777')
assert.equal(normalizarTelefono('(51) 999-888-777'), '51999888777')
assert.equal(normalizarTelefono(null), '')

// ── POST /enviar ─────────────────────────────────────────────────────────────
const cabOk = { authorization: `Bearer ${TOKEN}` }

const ok = validarEnvio({ cabeceras: cabOk, cuerpo: { to: '51999888777', text: 'Hola' }, tokenEsperado: TOKEN })
assert.deepEqual(ok, { ok: true, to: '51999888777', text: 'Hola' })

// Normaliza el teléfono de entrada.
assert.equal(
  validarEnvio({ cabeceras: cabOk, cuerpo: { to: '+51 999 888 777', text: 'x' }, tokenEsperado: TOKEN }).to,
  '51999888777'
)

// Los códigos de error tienen que distinguir "tu token" de "tu payload":
// un 500 genérico dejaría al panel de Xioon adivinando.
assert.equal(validarEnvio({ cabeceras: {}, cuerpo: { to: '51999888777', text: 'x' }, tokenEsperado: TOKEN }).estado, 401)
assert.equal(validarEnvio({ cabeceras: { authorization: 'Bearer malo' }, cuerpo: { to: '51999888777', text: 'x' }, tokenEsperado: TOKEN }).estado, 401)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: { text: 'x' }, tokenEsperado: TOKEN }).estado, 400)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: { to: '123', text: 'x' }, tokenEsperado: TOKEN }).estado, 400)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: { to: '51999888777' }, tokenEsperado: TOKEN }).estado, 400)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: { to: '51999888777', text: '   ' }, tokenEsperado: TOKEN }).estado, 400)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: { to: '51999888777', text: 'a'.repeat(4097) }, tokenEsperado: TOKEN }).estado, 400)
assert.equal(validarEnvio({ cabeceras: cabOk, cuerpo: null, tokenEsperado: TOKEN }).estado, 400)

// El token se comprueba ANTES del payload: un payload roto no debe revelar
// que el token era correcto.
assert.equal(validarEnvio({ cabeceras: {}, cuerpo: null, tokenEsperado: TOKEN }).estado, 401)

// ── Cuerpo para la Cloud API ─────────────────────────────────────────────────
assert.deepEqual(cuerpoCloudApi('51999888777', 'Hola'), {
  messaging_product: 'whatsapp',
  recipient_type: 'individual',
  to: '51999888777',
  type: 'text',
  text: { preview_url: false, body: 'Hola' },
})

// ── Respuesta al panel ───────────────────────────────────────────────────────
assert.deepEqual(
  respuestaEnvio({ messages: [{ id: 'wamid.HBgLNTE5OTk4ODg3NzcVAgARGBI=' }] }),
  { estado: 200, cuerpo: { ok: true, id: 'wamid.HBgLNTE5OTk4ODg3NzcVAgARGBI=' } }
)

// La Cloud API devuelve 200 con `error` en algunos fallos: no basta el código HTTP.
const fallo = respuestaEnvio({ error: { message: 'Invalid parameter', code: 100 } })
assert.equal(fallo.estado, 502)
assert.equal(fallo.cuerpo.ok, false)
assert.equal(fallo.cuerpo.codigo, 100)
assert.match(fallo.cuerpo.error, /Invalid parameter/)

assert.equal(respuestaEnvio({}).estado, 502, 'sin id es un fallo, no un éxito')
assert.equal(respuestaEnvio(null).cuerpo.ok, false)

// ── Entrantes: webhook real de la Cloud API ──────────────────────────────────
const webhookTexto = {
  object: 'whatsapp_business_account',
  entry: [{
    id: '102290129340398',
    changes: [{
      field: 'messages',
      value: {
        messaging_product: 'whatsapp',
        metadata: { display_phone_number: '15550783881', phone_number_id: XIOON_PHONE_ID },
        contacts: [{ profile: { name: 'Giorgio P' }, wa_id: '51999888777' }],
        messages: [{
          from: '51999888777',
          id: 'wamid.ABC',
          timestamp: '1673890000',
          type: 'text',
          text: { body: 'Quiero info del plan' },
        }],
      },
    }],
  }],
}

assert.deepEqual(extraerEntrantes(webhookTexto, XIOON_PHONE_ID), [{
  canal: 'whatsapp',
  tel: '51999888777',
  texto: 'Quiero info del plan',
  nombre: 'Giorgio P',
}])

// Filtro por número de negocio: no se reenvía la conversación de otros clientes.
assert.deepEqual(extraerEntrantes(webhookTexto, '999999999999999'), [], 'otro número → nada')
assert.equal(extraerEntrantes(webhookTexto, '').length, 1, 'sin filtro acepta todos')

// Los acuses de entrega llegan por el mismo webhook y NO son mensajes.
const webhookStatus = {
  entry: [{
    changes: [{
      field: 'messages',
      value: {
        metadata: { phone_number_id: XIOON_PHONE_ID },
        statuses: [{ id: 'wamid.ABC', status: 'delivered', recipient_id: '51999888777' }],
      },
    }],
  }],
}
assert.deepEqual(extraerEntrantes(webhookStatus, XIOON_PHONE_ID), [], 'un acuse no se reenvía')

// Los mensajes que no son texto no tienen cuerpo que mandar.
const webhookImagen = {
  entry: [{
    changes: [{
      field: 'messages',
      value: {
        metadata: { phone_number_id: XIOON_PHONE_ID },
        contacts: [{ profile: { name: 'X' }, wa_id: '51999888777' }],
        messages: [{ from: '51999888777', type: 'image', image: { id: '123' } }],
      },
    }],
  }],
}
assert.deepEqual(extraerEntrantes(webhookImagen, XIOON_PHONE_ID), [], 'una imagen no se reenvía como texto')

// Varios mensajes en un solo webhook: la Cloud API los agrupa.
const webhookDoble = JSON.parse(JSON.stringify(webhookTexto))
webhookDoble.entry[0].changes[0].value.messages.push({
  from: '51988777666', id: 'wamid.DEF', type: 'text', text: { body: 'Segundo' },
})
webhookDoble.entry[0].changes[0].value.contacts.push({ profile: { name: 'Otro' }, wa_id: '51988777666' })
const dobles = extraerEntrantes(webhookDoble, XIOON_PHONE_ID)
assert.equal(dobles.length, 2)
assert.equal(dobles[1].nombre, 'Otro', 'empareja cada mensaje con SU contacto')

// Sin nombre de perfil no se rompe: el campo va vacío.
const sinNombre = JSON.parse(JSON.stringify(webhookTexto))
delete sinNombre.entry[0].changes[0].value.contacts
assert.equal(extraerEntrantes(sinNombre, XIOON_PHONE_ID)[0].nombre, '')

// Payloads degenerados no deben reventar la rama y cortar a Sierra.
for (const basura of [null, undefined, {}, { entry: null }, { entry: [{}] }, { entry: [{ changes: [{}] }] }]) {
  assert.deepEqual(extraerEntrantes(basura, XIOON_PHONE_ID), [])
}

console.log('✓ mensajes: 44 aserciones OK')
