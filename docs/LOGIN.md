# Acceso al panel

El panel usa **enlace mágico** (magic link) de Supabase Auth: sin contraseñas.
Escribes tu correo, te llega un enlace y entras con un click.

El registro está **cerrado**: `shouldCreateUser: false` en `Login.jsx`. Nadie se
da de alta solo — solo entra quien tú invites.

## Configuración en Supabase (una vez)

**1. URLs de retorno.** Authentication → URL Configuration:

- **Site URL:** la URL donde sirves el panel (ej. `https://panel.polonia-marketing.uk`)
- **Redirect URLs:** añade también `http://localhost:5173` para desarrollo

Sin esto el enlace del correo devuelve al sitio equivocado y el login falla.

**2. Invita a los usuarios.** Authentication → Users → **Invite user** → su
correo. Repítelo por cada persona que deba entrar.

Para quitarle el acceso a alguien: borra su usuario en esa misma pantalla. La
sesión que tuviera abierta caduca cuando expire su token.

## Cerrar el acceso a los datos

Invitar usuarios no basta por sí solo: mientras las políticas de
`01_rls.sql` sigan abiertas al rol `anon`, alguien con la URL podría leer datos
sin pasar por el login. El cierre real es ejecutar
[`02_cerrar_a_autenticados.sql`](../supabase/02_cerrar_a_autenticados.sql) una
vez que confirmes que entras con tu correo.

## Notas

- La sesión sobrevive a recargar y se renueva sola.
- El enlace caduca en una hora y es de un solo uso.
- Ábrelo **en el mismo navegador** desde el que lo pediste.
- "Cerrar sesión" está abajo del todo en la barra lateral, con tu correo.
- Supabase limita los correos en el plan gratuito. Si vas a invitar a mucha
  gente, configura un SMTP propio en Authentication → Emails.
