# Integración WhatsApp ↔ panel de Mensajes (Grupo Xioon AI)

Documento de contrato entre el sistema de Proyecto Polonia y el panel de
Mensajes y remarketing de Xioon (PC de Xioon, puerto 8670).

> **Estado: NADA DE ESTO EXISTE TODAVÍA.** Este documento describe qué hay hoy
> y qué habría que construir. Lo verificado está marcado como tal; el resto son
> propuestas de contrato, no rutas que ya respondan.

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

### 3.1 Enviar — falta construirlo

Contrato propuesto:

```
POST https://webhook.polonia-marketing.uk/enviar
Authorization: Bearer <token>
Content-Type: application/json

{ "to": "51999888777", "text": "..." }
```

### 3.2 Reenviar lo que entra — falta construirlo

Cada mensaje entrante de WhatsApp debería reenviarse a:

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
| `MENSAJES_ENVIO_TOKEN` | Backend de Polonia | Valida el `Bearer` que manda Xioon al llamar `/enviar` |
| `XIOON_PANEL_URL` | Backend de Polonia / n8n | A dónde reenviar lo que entra |
| `XIOON_PANEL_TOKEN` | Backend de Polonia / n8n | El `Bearer` que Polonia manda al panel de Xioon |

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

## 6. Qué falta, en orden

1. Confirmar con quien mantiene el backend si `/enviar` ya existe con otro
   nombre, y si hay alguna autenticación no usada por el frontend.
2. Backend: crear `POST /enviar` validando `MENSAJES_ENVIO_TOKEN`.
3. n8n: añadir al workflow `Meta → Sierra v4.0` un nodo HTTP Request en
   paralelo que haga POST a `XIOON_PANEL_URL/api/entrante`.
4. Esperar el permiso de WhatsApp de Meta para que circule tráfico real.
