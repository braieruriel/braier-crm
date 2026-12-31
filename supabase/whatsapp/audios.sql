-- Audios de WhatsApp a texto, y charlas internas (entre Uriel y Bernardo).
-- El audio NO se guarda: queda solo el enlace que manda YCloud hasta que se pasa a texto, y después se borra.
create table if not exists public.crm_wa_audios (
  id text primary key references public.crm_wa_mensajes(id) on delete cascade,
  link text not null default '',
  estado text not null default 'pendiente' check (estado in ('pendiente','listo','error')),
  intentos int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.crm_wa_audios enable row level security;
revoke all on public.crm_wa_audios from anon, authenticated;
-- Pase temporal de la rutina: dura 60 minutos y solo se guarda su huella.
alter table public.crm_wa_config add column if not exists pase_hash bytea, add column if not exists pase_hasta timestamptz;

create or replace function public.crm_wa_audio_guardar(p_llave text, p jsonb) returns int
language plpgsql security definer set search_path to '' as $$
declare n int;
begin
  if not public.crm_wa_llave_ok(p_llave) then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  insert into public.crm_wa_audios as a (id, link)
    select distinct on (m.id) m.id, r->>'audio' from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) r
      join public.crm_wa_mensajes m on m.id = r->>'id'
      where m.texto = '[Audio]' and not m.borrado and r->>'audio' like 'https://api.ycloud.com/v2/whatsapp/media/download/%'
    on conflict (id) do update set link = excluded.link, estado = 'pendiente', intentos = 0, updated_at = now() where a.estado <> 'listo';
  get diagnostics n = row_count; return n;
end $$;

create or replace function public.crm_wa_audio_pase() returns text
language plpgsql security definer set search_path to '' as $$
declare t text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.crm_wa_config set pase_hash = sha256(convert_to(t,'UTF8')), pase_hasta = now() + interval '60 minutes';
  return t;
end $$;
create or replace function public.crm_wa_pase_ok(p_pase text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.crm_wa_config where pase_hasta > now() and pase_hash = sha256(convert_to(coalesce(p_pase,''),'UTF8')));
$$;
create or replace function public.crm_wa_audio_lista(p_pase text) returns jsonb
language plpgsql stable security definer set search_path to '' as $$
begin
  if not public.crm_wa_pase_ok(p_pase) then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'link', a.link) order by m.fecha desc), '[]'::jsonb)
    from public.crm_wa_audios a join public.crm_wa_mensajes m using (id) where a.estado = 'pendiente' and not m.borrado);
end $$;
-- Guarda el texto (vacío = no se entiende nada) o anota que falló. A los 3 intentos deja de probar.
create or replace function public.crm_wa_audio_texto(p_pase text, p_id text, p_texto text, p_ok boolean) returns void
language plpgsql security definer set search_path to '' as $$
declare k text; t text := btrim(coalesce(p_texto,''));
begin
  if not public.crm_wa_pase_ok(p_pase) then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  if not p_ok then
    update public.crm_wa_audios set intentos = intentos + 1, estado = case when intentos >= 2 then 'error' else 'pendiente' end, updated_at = now() where id = p_id and estado = 'pendiente';
    return;
  end if;
  update public.crm_wa_audios set estado = 'listo', link = '', updated_at = now() where id = p_id and estado = 'pendiente';
  if not found then return; end if;
  update public.crm_wa_mensajes set texto = '[Audio] ' || case when t = '' then '(no se entiende)' else left(t, 8000) end, leido_at = null
    where id = p_id and texto = '[Audio]' and not borrado returning tel_key into k;
  if t ~* '(alquil|departamento|depto|d[uú]plex|propiedad|inmueble|zona ?prop|la voz|marketplace|expensas|garant|dormitorio|visita|publicaci[oó]n|aviso)' then
    update public.crm_wa_chats set estado = 'posible', updated_at = now() where tel_key = k and estado = 'desconocido'
      and exists (select 1 from public.crm_wa_mensajes where id = p_id and direccion = 'in');
  end if;
end $$;

-- Charla interna: se guarda y se lee para enterarse de novedades de propiedades, pero no es un lead.
alter table public.crm_wa_chats drop constraint if exists crm_wa_chats_estado_check;
alter table public.crm_wa_chats add constraint crm_wa_chats_estado_check check (estado in ('lead','posible','desconocido','ignorar','interno'));
create or replace function public.crm_wa_vincular(p_key text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare pid uuid;
begin
  if exists (select 1 from public.crm_wa_chats where tel_key = p_key and estado = 'interno') then return null; end if;
  select id into pid from public.crm_people where activo and p_key <> '' and public.crm_phone_key(telefono) = p_key
    order by (posible_duplicado_de is not null), created_at limit 1;
  if pid is not null then
    update public.crm_wa_chats set person_id = pid, estado = 'lead', updated_at = now()
      where tel_key = p_key and estado <> 'ignorar' and (person_id is distinct from pid or estado <> 'lead');
  end if;
  return pid;
end $$;
create or replace function public.crm_wa_pendientes(p_limite int default 40) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x record;
begin
  for x in select tel_key from public.crm_wa_chats where person_id is null and estado not in ('ignorar','interno') loop perform public.crm_wa_vincular(x.tel_key); end loop;
  return (select coalesce(jsonb_agg(j),'[]'::jsonb) from (
    select jsonb_build_object('tel_key', c.tel_key, 'estado', c.estado, 'person_id', c.person_id, 'nombre', c.nombre, 'resumen', c.resumen,
      'mensajes', (select jsonb_agg(jsonb_build_object('id',m.id,'de',m.direccion,'tipo',m.tipo,'texto',m.texto,'fecha',m.fecha,'nuevo',m.leido_at is null) order by m.fecha)
        from (select * from public.crm_wa_mensajes where tel_key = c.tel_key order by fecha desc limit 80) m)) j
    from public.crm_wa_chats c where c.estado in ('lead','posible','interno')
      and exists (select 1 from public.crm_wa_mensajes m where m.tel_key = c.tel_key and m.leido_at is null)
    order by greatest(c.ultimo_in, c.ultimo_out) desc limit p_limite) q);
end $$;

revoke all on function public.crm_wa_audio_guardar(text,jsonb), public.crm_wa_audio_pase(), public.crm_wa_pase_ok(text), public.crm_wa_audio_lista(text),
  public.crm_wa_audio_texto(text,text,text,boolean), public.crm_wa_vincular(text), public.crm_wa_pendientes(int) from public, anon, authenticated;
grant execute on function public.crm_wa_audio_guardar(text,jsonb), public.crm_wa_audio_lista(text), public.crm_wa_audio_texto(text,text,text,boolean) to service_role;
