-- Row Level Security para el panel de Polonia
-- =============================================
-- Pégalo completo en Supabase → SQL Editor → Run.
-- Es idempotente: puedes ejecutarlo varias veces sin romper nada.
--
-- CONTEXTO: hasta ahora el panel usaba la key `service_role` desde el
-- navegador. Esa key ignora RLS por diseño, así que las políticas de abajo
-- no sirven de nada mientras siga en uso. El orden correcto es:
--   1. Ejecutar este script
--   2. Rotar la service_role key (Settings → API → Rotate)
--   3. Poner la key `anon` en VITE_SUPABASE_ANON_KEY
--
-- IMPORTANTE — LEE ESTO ANTES DE EJECUTAR:
-- Estas políticas exigen usuario autenticado (`authenticated`). El panel HOY
-- NO TIENE LOGIN, así que al aplicarlas dejará de leer datos hasta que se le
-- añada autenticación de Supabase.
--
-- Si necesitas que el panel siga funcionando mientras tanto, ejecuta solo la
-- SECCIÓN A y deja la B comentada: eso ya te quita el riesgo grande (escritura
-- y borrado masivo con service_role) aunque la lectura siga siendo pública.
-- La SECCIÓN B es el objetivo final, junto con el login.

begin;

-- ============================================================
-- SECCIÓN A — Activar RLS y cerrar la escritura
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
-- SECCIÓN B — Cerrar la lectura a usuarios autenticados
-- ============================================================
-- Descomenta este bloque CUANDO el panel tenga login de Supabase.
-- Sustituye por completo a las políticas anon de la sección A.
--
-- drop policy if exists "lectura anon leads"     on public.leads;
-- drop policy if exists "lectura anon mensajes"  on public.mensajes;
-- drop policy if exists "lectura anon clientes"  on public.clientes;
-- drop policy if exists "alta anon clientes"     on public.clientes;
-- drop policy if exists "edicion anon clientes"  on public.clientes;
--
-- revoke all on public.leads    from anon;
-- revoke all on public.mensajes from anon;
-- revoke all on public.clientes from anon;
--
-- grant select                 on public.leads    to authenticated;
-- grant select                 on public.mensajes to authenticated;
-- grant select, insert, update on public.clientes to authenticated;
--
-- create policy "lectura auth leads"     on public.leads    for select to authenticated using (true);
-- create policy "lectura auth mensajes"  on public.mensajes for select to authenticated using (true);
-- create policy "lectura auth clientes"  on public.clientes for select to authenticated using (true);
-- create policy "alta auth clientes"     on public.clientes for insert to authenticated with check (true);
-- create policy "edicion auth clientes"  on public.clientes for update to authenticated using (true) with check (true);


-- ============================================================
-- Arreglo de deuda: created_at lo pone el navegador
-- ============================================================
-- El panel manda `new Date().toISOString()` desde el cliente, así que la fecha
-- depende del reloj del usuario. Con un DEFAULT en la base se puede quitar del
-- frontend (está marcado con un TODO en Clientes.jsx).
alter table public.clientes
  alter column created_at set default now();

commit;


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
