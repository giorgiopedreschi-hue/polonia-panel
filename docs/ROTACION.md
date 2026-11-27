# Rotación de credenciales expuestas

Dos secretos estuvieron escritos en el código fuente y siguen en el historial de
git. Sacarlos del código **no los invalida**: cualquiera con una copia del repo
puede recuperarlos de un commit viejo. Hay que rotarlos.

Ninguno de estos pasos se puede automatizar desde este entorno: requieren tu
sesión de Supabase y tu cuenta de Telegram, y la política de red de la sesión
bloquea ambos dominios. Son unos 10 minutos en total.

---

## 1. Supabase — key `service_role` · 🔴 crítico

**Qué pasó:** la key estaba en `src/App.jsx:13`. Es `service_role`, que ignora
todas las políticas RLS: lectura, escritura y borrado total sobre cualquier
tabla, para cualquiera que abriera el panel y pulsara F12.

**Proyecto afectado:** `scjbfdbyygmkenjubdzg`

1. Ejecuta primero `npm run supabase:setup` (ver [`LOGIN.md`](LOGIN.md)).
   Aplica RLS y deja el panel funcionando con la key anon.
2. **Settings → API Keys** → junto a `service_role`, **Rotate**.
   Esto invalida la vieja al instante. Si algún backend o workflow de n8n la
   usa, actualízalos en el mismo momento — se caerán hasta que lo hagas.
3. Copia la key **`anon`** (esa sí es pública por diseño) a tu `.env`:

   ```
   VITE_SUPABASE_ANON_KEY=<la key anon>
   ```

4. Arranca el panel. Si te equivocas y pegas la `service_role`, el panel se
   niega a arrancar y te lo dice — la validación está en `src/lib/config.js`.

**Comprobación:** en SQL Editor, `select tablename, rowsecurity from pg_tables
where schemaname='public';` — las tres tablas deben dar `true`.

---

## 2. Telegram — bot token · 🟠 alto

**Qué pasó:** el token estaba en `src/components/Flujos.jsx:46`, dentro del JSON
del workflow que además se imprimía en pantalla junto a un botón "Copiar JSON".
Permite enviar y leer mensajes como tu bot.

**Token expuesto:** empieza por `8488506825:` · **Chat ID:** `6128032318`

1. Abre [@BotFather](https://t.me/BotFather) en Telegram.
2. `/mybots` → elige el bot → **API Token** → **Revoke current token**.
3. Copia el token nuevo.
4. En el panel: pestaña **Flujos N8n** → botón 🔑 → pega el token nuevo y el
   chat ID → **Guardar y conectar**. Se guarda en el `localStorage` de tu
   navegador, ya no en el código.
5. Si tienes workflows ya creados en n8n con el token viejo, actualiza el nodo
   Telegram de cada uno.

---

## 3. Verify token de Meta · 🟡 medio

`polonia2024` estaba impreso en la UI del tab Flujos. Ya no se muestra, pero
sigue en el historial. Es el secreto compartido que Meta usa para validar tu
webhook — cámbialo por una cadena aleatoria:

```bash
openssl rand -hex 24
```

Ponlo en el nodo Webhook de n8n y en **Meta Developers → WhatsApp →
Configuration → Verify Token**. Ambos lados deben coincidir.

---

## 4. Historial de git — opcional

Rotar los tres secretos ya los deja inservibles, así que **purgar el historial
no es urgente**. Solo hazlo si el repositorio va a hacerse público.

Reescribir el historial obliga a todo el mundo a volver a clonar y rompe las
referencias de los PR abiertos. No lo hagas con este PR sin cerrar.

```bash
# Requiere: pip install git-filter-repo
git filter-repo --replace-text <(cat <<'EOF'
8488506825:AAEs0gAP7FWHToQVVPRjDNqiCiV8pc-VW28==>***RETIRADO***
polonia2024==>***RETIRADO***
EOF
)
git push --force-with-lease --all
```

Para la key de Supabase, añade su valor completo al mismo archivo de reemplazos.

---

## Lo que sigue abierto

**La lectura sigue abierta hasta el último paso.** Con RLS y la key anon
aplicados, quien tenga la URL todavía puede leer leads y clientes. Es
deliberado: así el panel no se queda a oscuras mientras rotas las keys. RLS ya
elimina el riesgo grande — nadie puede borrar ni alterar el esquema — pero no es
control de acceso.

El login por enlace mágico ya está implementado. El cierre se completa con
`npm run supabase:cerrar`, que restringe todo a usuarios autenticados — hazlo
en cuanto confirmes que entras con tu correo. Detalles en [`LOGIN.md`](LOGIN.md).
