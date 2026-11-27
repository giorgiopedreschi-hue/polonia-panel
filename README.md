# Polonia Panel

Panel de control de Polonia Marketing. React 19 + Vite.

## Fases

El producto tiene dos fases y el panel se adapta con `VITE_FASE`:

- **Fase 1** (por defecto) — simulación de creativos con MiroFish antes de lanzar
  a Meta. Pestañas: Dashboard, Clientes, Campañas IA, Flujos N8n.
- **Fase 2** — añade WhatsApp: scoring de conversaciones y respuestas del agente
  Sierra. Suma las pestañas Analytics y Agente IA. Requiere el permiso de
  WhatsApp Business concedido por Meta.

## Puesta en marcha

```bash
npm install
cp .env.example .env    # y completa los valores
npm run dev
```

El panel se niega a arrancar si falta configuración obligatoria, y muestra en
pantalla exactamente qué falta.

## Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `VITE_SUPABASE_URL` | sí | URL del proyecto Supabase |
| `VITE_SUPABASE_ANON_KEY` | sí | Key **anon** (nunca `service_role`) |
| `VITE_API_BASE` | sí | Backend de Sierra / MiroFish |
| `VITE_N8N_BASE` | no | URL de n8n. Sin ella, el tab Flujos queda desactivado |
| `VITE_FASE` | no | `1` (por defecto) o `2` |

> **Todo lo que empieza por `VITE_` se compila dentro del bundle** y es visible
> para cualquiera que abra el panel en el navegador. Ahí solo van valores
> públicos. La key anon únicamente es segura con RLS activado en las tablas
> `leads`, `mensajes` y `clientes`.

Las credenciales de n8n y Telegram no van en `.env`: se introducen desde la UI
del tab Flujos y se guardan en el `localStorage` del navegador.

## Acceso

El panel exige login por enlace mágico, sin contraseñas. No hay registro
abierto: los usuarios se invitan desde Supabase.

La configuración del proyecto está automatizada — RLS, permisos y ajustes de
Auth se aplican con `npm run supabase:setup`. Los detalles y los pasos que
siguen siendo manuales están en [`docs/LOGIN.md`](docs/LOGIN.md).

## Integraciones

- **Panel de Mensajes de Xioon** — contrato para conectar WhatsApp con el panel
  de Grupo Xioon AI: [`docs/INTEGRACION-MENSAJES.md`](docs/INTEGRACION-MENSAJES.md).
  Las dos piezas están construidas y probadas como workflows de n8n en
  `integraciones/mensajes/n8n/`, sin desplegar: faltan las variables de entorno
  y el permiso de WhatsApp de Meta.

## Estructura

```
src/
  lib/
    config.js    Configuración desde entorno + validación de arranque
    api.js       Cliente HTTP con timeout, cancelación y validación de respuesta
    scoring.js   Fuente única de verdad para los scores 0-100
    n8n.js       Emparejado de plantillas con workflows reales de n8n
    supabase.js  Cliente único de Supabase (lleva la sesión)
    useSesion.js Hook de sesión: cargando / sin sesión / dentro
  components/
    Dashboard.jsx  Campanas.jsx  Clientes.jsx  Flujos.jsx
    Analytics.jsx  Agente.jsx                       (Fase 2)
    Login.jsx         Enlace mágico
    MiroFish.jsx      ScoreBadge + SimulacionDetalle
    ErrorBoundary.jsx ConfigError.jsx
```

## Scripts

```bash
npm run dev              # servidor de desarrollo
npm run build            # build de producción
npm run lint             # eslint
npm test                 # pruebas de scoring y emparejado n8n

npm run supabase:setup   # RLS + configuración de Auth en el proyecto
npm run supabase:cerrar  # cierra el acceso a usuarios autenticados

npm run mensajes:probar     # corre el código de los workflows con datos de prueba
npm run mensajes:construir  # regenera los JSON de n8n desde lib/mapeo.mjs
npm run mensajes:verificar  # avisa si los JSON quedaron desfasados
```

## Deuda conocida

Estos puntos no se pueden resolver desde el frontend:

- **Rotar credenciales.** Solo tú puedes: requiere tu sesión de Supabase y tu
  cuenta de Telegram. Runbook en [`docs/ROTACION.md`](docs/ROTACION.md).
- **Invitar usuarios.** Authentication → Users → Invite, un correo por persona.
- **`clientes.created_at`.** Lo pone el navegador. Debería ser `DEFAULT now()`
  en Postgres.
- **Endpoint `POST /prompt`.** El botón "Guardar Prompt" ahora envía de verdad;
  si el backend no expone esa ruta, mostrará el error en lugar de fingir éxito.
- **Predicción de costo.** MiroFish estima calidad de creativo y CTR, pero no
  costo. Para optimizar CPA hace falta leer CPM y gasto reales desde la Meta
  Marketing API (`/insights`) y registrar el resultado real de cada creativo,
  para poder medir el error del modelo y recalibrar los umbrales (hoy 70/50,
  sin calibrar).
