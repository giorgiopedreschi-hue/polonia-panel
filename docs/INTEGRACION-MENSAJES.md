# Integración WhatsApp ↔ panel de Mensajes (Grupo Xioon AI)

Documento de contrato entre el sistema de Proyecto Polonia y el panel de
Mensajes y remarketing de Xioon (PC de Xioon, puerto 8670).

> **Estado: las dos piezas están CONSTRUIDAS y PROBADAS, sin desplegar.**
> Son dos workflows de n8n en [`integraciones/mensajes/n8n/`](../integraciones/mensajes/n8n/),
> listos para importar. No han tocado Meta ni el panel de Xioon: falta
> importarlos, poner las variables y esperar el permiso de WhatsApp (§5).

---

## 1. URL pública de Polonia

```
https://webhook.polonia-marketing.uk
```

El frontend la lee de `VITE_API_BASE` y no tiene valor por defecto: si falta,
el panel se niega a arrancar. El valor de arriba es el que viene en
`.env.example`.

## 2. Rutas que SÍ existen (verificado en el código del frontend)

Son las once que el panel consume hoy. Ninguna manda cabecera de autenticación:

| Método | Ruta | Para qué |
|---|---|---|
| GET | `/health` | Estado del sistema |
| GET | `/clientes` | Lista de clientes |
| GET | `/campanas/{clienteId}` | Campañas de un cliente |
| POST | `/entrenar-campana` | Crear campaña + simular con MiroFish |
| GET | `/simular/historial/{clienteId}` | Historial de simulaciones |
| GET | `/analytics/{clienteId}?periodo=N` | Métricas |
| GET | `/analytics/{clienteId}/mensajes?limite=N` | Últimos mensajes |
| POST | `/modelo` | Cambiar modelo del agente |
| POST | `/prompt` | Guardar prompt del sistema |
| POST | `/test` | Probar el agente |

**No existe ninguna ruta de envío.** Búsqueda de `/enviar`, `/send`,
`sendMessage` y equivalentes en todo `src/`: cero resultados.

**No existe autenticación.** Búsqueda de `authorization` y `bearer` en todo
`src/`: cero resultados. El frontend llama al backend sin credenciales.

> El backend corre fuera de este repositorio y no es alcanzable desde la sesión
> donde se escribió este documento, así que **no se pudo comprobar si el
> servidor expone rutas que el frontend no usa.** Quien mantenga el backend debe
> confirmarlo: puede que `/enviar` ya exista sin que el panel lo llame.

## 3. Lo que pide el panel de Xioon

### 3.1 Enviar — construido

`integraciones/mensajes/n8n/polonia-enviar.json`

```
POST https://webhook.polonia-marketing.uk/enviar
Authorization: Bearer <token>
Content-Type: application/json

{ "to": "51999888777", "text": "..." }
```

### 3.2 Reenviar lo que entra — construido

`integraciones/mensajes/n8n/polonia-entrantes-xioon.json`

```
POST <url-del-panel>/api/entrante
{ "canal": "whatsapp", "tel": "...", "texto": "...", "nombre": "..." }
```

**Hoy el camino de entrada no se bifurca.** Lo que existe es el workflow de n8n
`Meta → Sierra v4.0`, que recibe los mensajes de WhatsApp desde Meta y los pasa
al agente Sierra, y punto. El reenvío al panel de Xioon es un nodo HTTP Request
nuevo en ese mismo workflow, en paralelo al nodo de Sierra.

El webhook de entrada de Lead Ads, para referencia, es
`{N8N_BASE}/webhook/meta-leads`.

## 4. Nombres de las variables de los tokens

Hacen falta **dos tokens distintos**, en direcciones opuestas. El pedido
original hablaba de uno solo; confundirlos es la causa típica de que una
integración así falle:

| Variable | Quién la guarda | Para qué |
|---|---|---|
| `MENSAJES_ENVIO_TOKEN` | n8n de Polonia | Valida el `Bearer` que manda Xioon al llamar `/enviar` |
| `XIOON_PANEL_URL` | n8n de Polonia | A dónde reenviar lo que entra |
| `XIOON_PANEL_TOKEN` | n8n de Polonia | El `Bearer` que Polonia manda al panel de Xioon |
| `WHATSAPP_TOKEN` | n8n de Polonia | Token de la WhatsApp Cloud API (de Meta) |
| `XIOON_PHONE_NUMBER_ID` | n8n de Polonia | Número de Grupo Xioon: con él se envía y por él se filtran los entrantes |

Giorgio los pasará al panel en `.secretos/mensajes.json`.

> ### ⚠️ Nunca con prefijo `VITE_`
>
> Estos tres son secretos de **backend**. Cualquier variable que empiece por
> `VITE_` se compila dentro del bundle de JavaScript y queda visible para
> cualquiera que abra el panel y pulse F12.
>
> Este repositorio ya cometió ese error una vez: tenía la `service_role` key de
> Supabase escrita en `src/App.jsx` y un bot token de Telegram en
> `src/components/Flujos.jsx`. Ver [`ROTACION.md`](ROTACION.md).

## 5. Bloqueador: el permiso de WhatsApp

**Proyecto Polonia no tiene todavía autorización de Meta para operar WhatsApp.**
Está en Fase 1 (simulación de creativos); WhatsApp es Fase 2, y por eso las
pestañas Analytics y Agente IA van ocultas con `VITE_FASE=1`.

Consecuencia práctica: aunque se construyan las dos piezas de arriba, **no
habrá nada que enviar ni ningún mensaje entrante que reenviar** hasta que Meta
conceda el permiso. Se puede construir y probar contra datos de prueba, pero no
poner en producción.

## 6. Cómo instalarlo

### 6.1 Variables de entorno en n8n

Las cinco van en el entorno de n8n, **nunca con prefijo `VITE_`**:

| Variable | Qué es |
|---|---|
| `MENSAJES_ENVIO_TOKEN` | El Bearer que Polonia exige a Xioon en `/enviar` |
| `WHATSAPP_TOKEN` | Token de la WhatsApp Cloud API (de Meta) |
| `XIOON_PHONE_NUMBER_ID` | `phone_number_id` del número de Grupo Xioon |
| `XIOON_PANEL_URL` | Base del panel, p. ej. `http://192.168.1.50:8670` |
| `XIOON_PANEL_TOKEN` | El Bearer que Polonia manda al panel |

Los nodos las leen con `$env.NOMBRE`. **n8n bloquea `$env` en los nodos Code
por defecto**: hay que arrancarlo con

```
N8N_BLOCK_ENV_ACCESS_IN_NODE=false
```

Sin eso los dos workflows fallan con "access to env vars denied", que es el
error más fácil de confundir con un problema de token.

### 6.2 Workflow de envío

1. n8n → **Import from File** → `polonia-enviar.json`
2. Actívalo. La ruta queda en `<tu-n8n>/webhook/enviar`
3. Pásale a Xioon esa URL y el valor de `MENSAJES_ENVIO_TOKEN`

Prueba sin gastar un mensaje real: manda un token equivocado y comprueba que
responde `401`, y un `to` corto para ver el `400`. Ambos se resuelven antes de
llamar a Meta.

### 6.3 Rama de entrantes

El workflow `polonia-entrantes-xioon.json` trae un nodo
**DISPARADOR — sustituir** solo para poder importarlo y probarlo suelto. En
producción:

1. Abre el workflow `Meta → Sierra v4.0` que ya existe
2. Copia de `polonia-entrantes-xioon.json` los nodos
   **Extraer mensajes de Xioon** y **POST panel Xioon**, y pégalos ahí
3. Arrastra una **segunda** conexión desde la salida del nodo que ya recibe el
   webhook de Meta hasta *Extraer mensajes de Xioon*

El paso 3 es el que importa: **una segunda conexión, no mover la que ya va a
Sierra.** Si la rama se pone en serie, un fallo del panel de Xioon corta las
respuestas de Sierra.

Por eso el nodo `POST panel Xioon` lleva `onError: continueRegularOutput`,
3 reintentos y timeout de 10s: si el panel está caído, la ejecución sigue.

### 6.4 Verificar

```bash
npm run mensajes:probar      # corre el código de los nodos con datos de prueba
npm run mensajes:verificar   # avisa si los JSON quedaron desfasados
npm test                     # incluye las dos comprobaciones
```

`npm run mensajes:probar` ejecuta el JavaScript que está **dentro** de los
nodos, no una copia: valida token, normaliza teléfonos, traduce errores de Meta
y comprueba que un acuse de entrega o un mensaje de otro cliente no se reenvían.

## 7. Cómo está hecho

La lógica vive una sola vez en
[`integraciones/mensajes/lib/mapeo.mjs`](../integraciones/mensajes/lib/mapeo.mjs),
con pruebas en `tests/mensajes.test.mjs`. De ahí se **incrusta** en los nodos
Code (`npm run mensajes:construir`), porque un nodo de n8n no puede importar
módulos del repositorio.

Así el código que corre en producción es exactamente el que pasan las pruebas.
`tests/workflows.test.mjs` falla si alguien cambia la lógica y no regenera —
comprobado provocando el desfase a propósito.

Decisiones que conviene conocer:

- **El token se valida antes del payload.** Un payload roto no debe revelar que
  el token era correcto.
- **Comparación del token en tiempo constante**, para no delatar el secreto por
  cuánto tarda en fallar.
- **`401` para el token, `400` para el payload, `502` para un fallo de Meta.**
  Un `500` genérico dejaría a Xioon adivinando.
- **La Cloud API contesta `200` con `error` en algunos fallos**, así que no basta
  mirar el código HTTP: el nodo HTTP lleva `neverError` y la traducción mira el
  cuerpo.
- **Los acuses de entrega y los mensajes no-texto no se reenvían.** El webhook
  de Meta los entrega por el mismo sitio; mandarlos al panel como si fueran
  mensajes escritos lo llenaría de ruido.
- **Filtro por `phone_number_id`**, para no reenviar a Xioon la conversación de
  otros clientes de Polonia.

## 8. Qué falta

1. Confirmar con quien mantiene el backend si `/enviar` ya existe con otro
   nombre. Si existe, estos workflows sobran o hay que renombrar la ruta.
2. Importar, poner las cinco variables y activar.
3. **Esperar el permiso de WhatsApp de Meta.** Hasta entonces no hay tráfico
   real que mover (§5).
