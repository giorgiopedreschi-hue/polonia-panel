-- Row Level Security para el panel de Polonia
-- =============================================
-- Se aplica con `npm run supabase:setup` (o a mano en SQL Editor → Run).
-- Es idempotente: puedes ejecutarlo varias veces sin romper nada.
--
-- CONTEXTO: hasta ahora el panel usaba la key `service_role` desde el
-- navegador. Esa key ignora RLS por diseño, así que las políticas de abajo
-- no sirven de nada mientras siga en uso.
--
-- ORDEN COMPLETO (el login ya está implementado en src/components/Login.jsx):
--   1. Ejecuta este script  → RLS activo, panel sigue funcionando
--   2. Rota la service_role key y pon la anon en VITE_SUPABASE_ANON_KEY
--   3. Despliega el panel con login y comprueba que entras con tu correo
--   4. `npm run supabase:cerrar` → cierra el acceso público
--
-- Este script deja la LECTURA abierta al rol anon a propósito: así el panel no
-- se queda a oscuras entre el paso 1 y el 4. Ya elimina el riesgo grande —
-- borrado y cambios de esquema, que la service_role sí permitía— pero no es
-- control de acceso. Eso lo da el paso 4.


-- ============================================================
-- Activar RLS y cerrar la escritura
-- ============================================================
-- Con RLS activo y sin políticas, nadie que use la key anon puede tocar nada.
-- Después damos permisos de solo lectura, que es lo que el panel necesita hoy.

alter table public.leads    enable row level security;
alter table public.mensajes enable row level security;
alter table public.clientes enable row level security;

-- Forzar RLS también para el dueño de la tabla. Sin esto, cualquier conexión
-- que actúe como owner se salta las políticas.
alter table public.leads    force row level security;
alter table public.mensajes force row level security;
alter table public.clientes force row level security;

-- Quitar permisos heredados que PostgREST expone por defecto.
revoke all on public.leads    from anon;
revoke all on public.mensajes from anon;
revoke all on public.clientes from anon;

-- El panel en Fase 1 solo lee leads y mensajes; sobre clientes también escribe.
grant select                     on public.leads    to anon;
grant select                     on public.mensajes to anon;
grant select, insert, update     on public.clientes to anon;

-- Lectura pública (equivale a lo que el panel ya hacía, pero sin poder borrar
-- ni alterar el esquema, que es lo que la service_role sí permitía).
drop policy if exists "lectura anon leads"    on public.leads;
drop policy if exists "lectura anon mensajes" on public.mensajes;
drop policy if exists "lectura anon clientes" on public.clientes;

create policy "lectura anon leads"    on public.leads    for select to anon using (true);
create policy "lectura anon mensajes" on public.mensajes for select to anon using (true);
create policy "lectura anon clientes" on public.clientes for select to anon using (true);

-- Alta y edición de clientes desde el panel. Nada de DELETE: el panel nunca
-- borra, y no concederlo evita un borrado accidental o malicioso.
drop policy if exists "alta anon clientes"   on public.clientes;
drop policy if exists "edicion anon clientes" on public.clientes;

create policy "alta anon clientes"    on public.clientes for insert to anon with check (true);
create policy "edicion anon clientes" on public.clientes for update to anon using (true) with check (true);


-- ============================================================
-- Cerrar a usuarios autenticados
-- ============================================================
-- Está en supabase/cerrar_a_autenticados.sql y se aplica con
-- `npm run supabase:cerrar`, una vez que el panel con login esté desplegado y
-- hayas comprobado que entras con tu correo.

-- ============================================================
-- Arreglo de deuda: created_at lo pone el navegador
-- ============================================================
-- El panel manda `new Date().toISOString()` desde el cliente, así que la fecha
-- depende del reloj del usuario. Con un DEFAULT en la base se puede quitar del
-- frontend (está marcado con un TODO en Clientes.jsx).
alter table public.clientes
  alter column created_at set default now();



-- ============================================================
-- Verificación — ejecútalo aparte después del commit
-- ============================================================
-- Debe listar las tres tablas con rowsecurity = true:
--
--   select tablename, rowsecurity
--   from pg_tables
--   where schemaname = 'public'
--     and tablename in ('leads','mensajes','clientes');
--
-- Y las políticas activas:
--
--   select tablename, policyname, roles, cmd
--   from pg_policies
--   where schemaname = 'public'
--   order by tablename, policyname;
