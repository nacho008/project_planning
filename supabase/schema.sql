-- Plan de obra: tablas, permisos y tiempo real. Pegalo completo en Supabase > SQL Editor y ejecutalo una vez.
begin;

create table public.obras (
  id text primary key check (id ~ '^[a-z0-9]{4,40}$'),
  data jsonb not null,
  owner uuid not null default auth.uid() references auth.users (id) on delete restrict,
  rev bigint not null default 1,
  updated_at timestamptz not null default now()
);
create table public.items ( -- etapas (sectors), contratistas (contractors) y tareas (tasks)
  obra_id text not null references public.obras (id) on delete cascade,
  kind text not null check (kind in ('sectors', 'contractors', 'tasks')),
  id text not null check (id ~ '^[A-Za-z0-9_]{1,60}$'),
  data jsonb not null check (pg_column_size(data) < 200000),
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid(),
  primary key (obra_id, kind, id)
);
create table public.miembros (
  obra_id text not null references public.obras (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  rol text not null check (rol in ('editor', 'lector')),
  primary key (obra_id, user_id)
);
create index on public.obras (owner);
create index on public.miembros (user_id);

-- Número de versión: evita que un aviso viejo pise un cambio nuevo
create schema if not exists private;
create function private.tocar() returns trigger language plpgsql set search_path = '' as $$
begin
  new.rev := old.rev + 1; new.updated_at := now();
  if tg_table_name = 'items' then new.updated_by := auth.uid(); end if;
  return new;
end $$;
create trigger tocar before update on public.obras for each row execute function private.tocar();
create trigger tocar before update on public.items for each row execute function private.tocar();

-- Obras que la persona puede ver, o editar
create function private.mis_obras(editar boolean) returns setof text language sql stable security definer set search_path = '' as $$
  select id from public.obras where owner = auth.uid()
  union
  select obra_id from public.miembros where user_id = auth.uid() and (not editar or rol = 'editor')
$$;
revoke all on function private.mis_obras(boolean) from public;
grant usage on schema private to authenticated;
grant execute on function private.mis_obras(boolean) to authenticated;

alter table public.obras enable row level security;
alter table public.items enable row level security;
alter table public.miembros enable row level security;

create policy ver on public.obras for select to authenticated using (owner = (select auth.uid()) or id in (select private.mis_obras(false)));
create policy crear on public.obras for insert to authenticated with check (owner = (select auth.uid()));
create policy editar on public.obras for update to authenticated using (id in (select private.mis_obras(true)));
create policy borrar on public.obras for delete to authenticated using (owner = (select auth.uid()));
create policy ver on public.items for select to authenticated using (obra_id in (select private.mis_obras(false)));
create policy crear on public.items for insert to authenticated with check (obra_id in (select private.mis_obras(true)));
create policy editar on public.items for update to authenticated using (obra_id in (select private.mis_obras(true))) with check (obra_id in (select private.mis_obras(true)));
create policy borrar on public.items for delete to authenticated using (obra_id in (select private.mis_obras(true)));
create policy ver on public.miembros for select to authenticated using (obra_id in (select private.mis_obras(false)));

-- Quien no inició sesión no accede a nada. El dueño y la versión no se pueden cambiar desde la app
revoke all on public.obras, public.items, public.miembros from anon, authenticated;
grant select, delete on public.obras to authenticated;
grant insert (id, data), update (data) on public.obras to authenticated;
grant select, delete on public.items to authenticated;
grant insert (obra_id, kind, id, data), update (obra_id, kind, id, data) on public.items to authenticated;
grant select on public.miembros to authenticated;

-- Equipo: solo el dueño suma o quita personas; cada una puede irse sola
create function public.equipo(p_obra text) returns table (user_id uuid, email text, rol text) language sql stable security definer set search_path = '' as $$
  select o.owner, u.email::text, 'dueño' from public.obras o join auth.users u on u.id = o.owner where o.id = p_obra and p_obra in (select private.mis_obras(false))
  union all
  select m.user_id, u.email::text, m.rol from public.miembros m join auth.users u on u.id = m.user_id where m.obra_id = p_obra and p_obra in (select private.mis_obras(false))
$$;
create function public.agregar_miembro(p_obra text, p_email text, p_rol text) returns void language plpgsql security definer set search_path = '' as $$
declare v uuid;
begin
  if not exists (select 1 from public.obras where id = p_obra and owner = auth.uid()) then raise exception 'Solo quien creó la obra puede sumar personas.'; end if;
  if p_rol is null or p_rol not in ('editor', 'lector') then raise exception 'Permiso inválido.'; end if;
  select id into v from auth.users where lower(email) = lower(trim(p_email)) limit 1;
  if v is null then raise exception 'No hay ningún usuario con ese correo.'; end if;
  if v = auth.uid() then raise exception 'Ya sos quien creó la obra.'; end if;
  insert into public.miembros values (p_obra, v, p_rol) on conflict (obra_id, user_id) do update set rol = excluded.rol;
end $$;
create function public.quitar_miembro(p_obra text, p_usuario uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_usuario is distinct from auth.uid() and not exists (select 1 from public.obras where id = p_obra and owner = auth.uid()) then raise exception 'Solo quien creó la obra puede quitar personas.'; end if;
  delete from public.miembros where obra_id = p_obra and user_id = p_usuario;
end $$;
revoke all on function public.equipo(text), public.agregar_miembro(text, text, text), public.quitar_miembro(text, uuid) from public, anon;
grant execute on function public.equipo(text), public.agregar_miembro(text, text, text), public.quitar_miembro(text, uuid) to authenticated;

-- Tiempo real: cada persona recibe solo los cambios de las obras que puede ver
alter publication supabase_realtime add table public.obras, public.items, public.miembros;

commit;
