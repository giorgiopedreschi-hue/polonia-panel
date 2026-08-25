# Acceso al panel

El panel usa **enlace mágico** (magic link) de Supabase Auth: sin contraseñas.
Escribes tu correo, te llega un enlace y entras con un click.

El registro está **cerrado por partida doble**: `shouldCreateUser: false` en
`Login.jsx` y `enable_signup = false` en `supabase/config.toml`. Nadie se da de
alta solo — solo entra quien tú invites.

## Puesta en marcha automatizada

En vez de configurar el dashboard a mano, hay un script que lo hace todo:

```bash
export SUPABASE_ACCESS_TOKEN=sbp_...          # supabase.com/dashboard/account/tokens
export SITE_URL=https://panel.tu-dominio.com  # a donde vuelve el enlace mágico

npm run supabase:setup
```

Eso aplica en el proyecto enlazado:

- **RLS** en `leads`, `mensajes` y `clientes`, con los permisos justos y sin
  `DELETE` para nadie
- **`created_at`** con `DEFAULT now()` (deja de depender del reloj del navegador)
- **Auth**: `site_url`, la URL de desarrollo como redirect válido, y el registro
  cerrado

Te pedirá la contraseña de Postgres, o la lees de `SUPABASE_DB_PASSWORD`.

Tras ejecutarlo, el panel **sigue funcionando**: la lectura queda abierta a
propósito para que no se quede a oscuras mientras terminas los pasos manuales.

## Los pasos que siguen siendo manuales

Son de propiedad de la cuenta y no se pueden automatizar desde el repo:

1. **Rotar la service_role key** — Settings → API Keys → Rotate.
   Ver [`ROTACION.md`](ROTACION.md).
2. **Poner la key `anon`** en tu `.env` como `VITE_SUPABASE_ANON_KEY`.
3. **Invitar usuarios** — Authentication → Users → **Invite user**, un correo
   por persona. Para quitarle el acceso a alguien, borra su usuario ahí mismo.

## Cerrar el acceso público

Invitar usuarios no basta por sí solo: hasta este punto la lectura sigue abierta
al rol `anon`, así que alguien con la URL podría leer datos sin pasar por el
login. Cuando confirmes que entras con tu correo:

```bash
npm run supabase:cerrar
```

Pide confirmación escrita, convierte el SQL en migración y la aplica. A partir
de ahí solo leen los usuarios autenticados. Commitea la migración que genera.

## Notas

- La sesión sobrevive a recargar y se renueva sola.
- El enlace caduca en una hora y es de un solo uso.
- Ábrelo **en el mismo navegador** desde el que lo pediste.
- "Cerrar sesión" está abajo del todo en la barra lateral, junto a tu correo.
- Supabase limita los correos en el plan gratuito. Si vas a invitar a mucha
  gente, configura un SMTP propio en Authentication → Emails.
