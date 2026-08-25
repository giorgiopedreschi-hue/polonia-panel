-- Cerrar el panel a usuarios autenticados
-- ========================================
-- Se aplica con `npm run supabase:cerrar`, DESPUÉS de la migración de RLS y
-- DESPUÉS de haber desplegado el panel
-- con login (rama con src/components/Login.jsx). Sustituye las políticas
-- abiertas de la Sección A por otras que exigen sesión iniciada.
--
-- Con 01 solo, cualquiera con la URL podía leer leads y clientes. Con esto,
-- solo entran las personas que invites desde
-- Supabase → Authentication → Users → Invite.
--
-- ANTES DE EJECUTAR, comprueba que puedes entrar al panel con tu correo. Si lo
-- corres sin haber desplegado el login, el panel se queda sin datos.


-- Fuera las políticas abiertas de la migración de RLS.
drop policy if exists "lectura anon leads"     on public.leads;
drop policy if exists "lectura anon mensajes"  on public.mensajes;
drop policy if exists "lectura anon clientes"  on public.clientes;
drop policy if exists "alta anon clientes"     on public.clientes;
drop policy if exists "edicion anon clientes"  on public.clientes;

-- El rol anon deja de poder tocar nada. Ojo: el login SÍ sigue funcionando —
-- Supabase Auth no pasa por estas tablas.
revoke all on public.leads    from anon;
revoke all on public.mensajes from anon;
revoke all on public.clientes from anon;

grant select                 on public.leads    to authenticated;
grant select                 on public.mensajes to authenticated;
grant select, insert, update on public.clientes to authenticated;

drop policy if exists "lectura auth leads"    on public.leads;
drop policy if exists "lectura auth mensajes" on public.mensajes;
drop policy if exists "lectura auth clientes" on public.clientes;
drop policy if exists "alta auth clientes"    on public.clientes;
drop policy if exists "edicion auth clientes" on public.clientes;

create policy "lectura auth leads"    on public.leads    for select to authenticated using (true);
create policy "lectura auth mensajes" on public.mensajes for select to authenticated using (true);
create policy "lectura auth clientes" on public.clientes for select to authenticated using (true);
create policy "alta auth clientes"    on public.clientes for insert to authenticated with check (true);
create policy "edicion auth clientes" on public.clientes for update to authenticated using (true) with check (true);

-- Sigue sin concederse DELETE: el panel nunca borra, y no darlo evita un
-- borrado accidental o malicioso aunque la cuenta esté comprometida.


-- Verificación: no debe quedar ninguna política para el rol `anon`.
--
--   select tablename, policyname, roles, cmd
--   from pg_policies
--   where schemaname = 'public'
--   order by tablename, policyname;
