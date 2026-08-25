#!/usr/bin/env bash
# Configura el proyecto Supabase del panel sin tocar el dashboard.
#
#   ./scripts/setup-supabase.sh setup    → RLS + config de Auth (el panel sigue vivo)
#   ./scripts/setup-supabase.sh cerrar   → cierra el acceso a usuarios autenticados
#
# Requisitos:
#   SUPABASE_ACCESS_TOKEN  token personal (supabase.com/dashboard/account/tokens)
#                          o haber hecho `supabase login`
#   SITE_URL               URL pública del panel (a donde vuelve el enlace mágico)
#   SUPABASE_DB_PASSWORD   contraseña de Postgres (opcional; si falta, la pide)
set -euo pipefail

PROJECT_REF="scjbfdbyygmkenjubdzg"
SB="npx --yes supabase@latest"
RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$RAIZ"

rojo()  { printf '\033[31m%s\033[0m\n' "$*" >&2; }
verde() { printf '\033[32m%s\033[0m\n' "$*"; }
info()  { printf '\033[2m%s\033[0m\n' "$*"; }

comprobar_requisitos() {
  if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
    rojo "Falta SUPABASE_ACCESS_TOKEN."
    rojo "Créalo en https://supabase.com/dashboard/account/tokens y expórtalo:"
    rojo "  export SUPABASE_ACCESS_TOKEN=sbp_..."
    exit 1
  fi
  if [[ -z "${SITE_URL:-}" ]]; then
    rojo "Falta SITE_URL — la URL pública del panel."
    rojo "  export SITE_URL=https://panel.tu-dominio.com"
    rojo "En desarrollo puedes usar http://localhost:5173"
    exit 1
  fi
}

enlazar() {
  info "Enlazando con el proyecto $PROJECT_REF…"
  if [[ -n "${SUPABASE_DB_PASSWORD:-}" ]]; then
    $SB link --project-ref "$PROJECT_REF" -p "$SUPABASE_DB_PASSWORD"
  else
    $SB link --project-ref "$PROJECT_REF"
  fi
}

case "${1:-setup}" in
  setup)
    comprobar_requisitos
    enlazar

    info "Subiendo configuración de Auth (site_url, redirects, registro cerrado)…"
    $SB config push --project-ref "$PROJECT_REF"

    info "Aplicando migraciones (RLS, permisos, created_at)…"
    $SB db push --linked

    verde ""
    verde "Listo. RLS activo y Auth configurado."
    verde ""
    info "Siguiente:"
    info "  1. Rota la service_role key: Settings → API Keys → Rotate"
    info "  2. Pon la key anon en .env como VITE_SUPABASE_ANON_KEY"
    info "  3. Invita usuarios: Authentication → Users → Invite"
    info "  4. Comprueba que entras al panel con tu correo"
    info "  5. Cierra el acceso público:  ./scripts/setup-supabase.sh cerrar"
    ;;

  cerrar)
    comprobar_requisitos
    ORIGEN="supabase/cerrar_a_autenticados.sql"
    [[ -f "$ORIGEN" ]] || { rojo "No existe $ORIGEN (¿ya lo cerraste?)"; exit 1; }

    rojo "Esto revoca el acceso del rol anon a leads, mensajes y clientes."
    rojo "Si el panel con login NO está desplegado y verificado, se quedará sin datos."
    read -r -p "¿Confirmas que ya entras al panel con tu correo? (escribe SI): " ok
    [[ "$ok" == "SI" ]] || { info "Cancelado."; exit 0; }

    DESTINO="supabase/migrations/$(date -u +%Y%m%d%H%M%S)_cerrar_a_autenticados.sql"
    git mv "$ORIGEN" "$DESTINO" 2>/dev/null || mv "$ORIGEN" "$DESTINO"
    info "Convertido en migración: $DESTINO"

    enlazar
    $SB db push --linked

    verde ""
    verde "Acceso cerrado. Solo entran los usuarios invitados."
    info "Commitea la migración para que quede en el historial."
    ;;

  *)
    rojo "Uso: $0 [setup|cerrar]"
    exit 1
    ;;
esac
