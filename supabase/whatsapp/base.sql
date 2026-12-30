-- WhatsApp Business como LECTOR del CRM. Solo recibe: acá no hay nada que mande mensajes.
-- Sin claves: la llave se genera en la base y solo se guarda su huella (hash).
create table if not exists public.crm_wa_config (
  id boolean primary key default true check (id),
  hash bytea,                             -- huella de la llave de la dirección que recibe
  numero_id text not null default '',     -- si está cargado, solo se aceptan mensajes de ese número (con YCloud: el número completo, solo dígitos)
  quien text not null default 'uriel' check (quien in ('uriel','papa')),
  activo boolean not null default false
);
create table if not exists public.crm_wa_chats (
  tel_key text primary key,               -- crm_phone_key: los 10 dígitos
  telefono text not null default '',
  nombre text not null default '',        -- como figura en WhatsApp
  person_id uuid references public.crm_people(id) on delete set null,
  estado text not null default 'desconocido' check (estado in ('lead','posible','desconocido','ignorar')),
  resumen text not null default '',       -- lo escribe la rutina de Claude
  resumen_at timestamptz,
  ultimo_in timestamptz, ultimo_out timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists crm_wa_chats_person on public.crm_wa_chats(person_id);
create table if not exists public.crm_wa_mensajes (
  id text primary key,                    -- id de WhatsApp: si llega dos veces, no se repite
  tel_key text not null references public.crm_wa_chats(tel_key) on delete cascade,
  direccion text not null check (direccion in ('in','out')),
  tipo text not null default 'text',
  texto text not null default '',
  fecha timestamptz not null,
  historial boolean not null default false,
  editado boolean not null default false,
  borrado boolean not null default false,
  leido_at timestamptz,                   -- cuándo lo leyó la rutina
  created_at timestamptz not null default now()
);
create index if not exists crm_wa_mensajes_chat on public.crm_wa_mensajes(tel_key, fecha desc);
create index if not exists crm_wa_mensajes_sin_leer on public.crm_wa_mensajes(tel_key) where leido_at is null;

alter table public.crm_wa_config enable row level security;
alter table public.crm_wa_chats enable row level security;
alter table public.crm_wa_mensajes enable row level security;
revoke all on public.crm_wa_config, public.crm_wa_chats, public.crm_wa_mensajes from anon, authenticated;
grant select on public.crm_wa_chats, public.crm_wa_mensajes to authenticated;
drop policy if exists crm_wa_chats_ver on public.crm_wa_chats;
create policy crm_wa_chats_ver on public.crm_wa_chats for select to authenticated using (public.is_braier_admin());
drop policy if exists crm_wa_mensajes_ver on public.crm_wa_mensajes;
create policy crm_wa_mensajes_ver on public.crm_wa_mensajes for select to authenticated using (public.is_braier_admin());

create or replace function public.crm_wa_llave_ok(p_llave text) returns boolean
language sql stable security definer set search_path to '' as $$
  select exists (select 1 from public.crm_wa_config c where c.activo and c.hash = sha256(convert_to(coalesce(p_llave,''),'UTF8')));
$$;

-- Une el chat con su lead por teléfono. Nunca crea personas ni toca las archivadas.
create or replace function public.crm_wa_vincular(p_key text) returns uuid
language plpgsql security definer set search_path to '' as $$
declare pid uuid;
begin
  select id into pid from public.crm_people where activo and p_key <> '' and public.crm_phone_key(telefono) = p_key
    order by (posible_duplicado_de is not null), created_at limit 1;
  if pid is not null then
    update public.crm_wa_chats set person_id = pid, estado = 'lead', updated_at = now()
      where tel_key = p_key and estado <> 'ignorar' and (person_id is distinct from pid or estado <> 'lead');
  end if;
  return pid;
end $$;

-- Entrada única. p: { numero_id, items:[{id,telefono,nombre,direccion,tipo,texto,fecha,historial,accion,original}] }
create or replace function public.crm_wa_recibir(p_llave text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare c public.crm_wa_config%rowtype; r jsonb; k text; f timestamptz; dir text; txt text; n int; pid uuid;
  per public.crm_people%rowtype; guardados int := 0; repetidos int := 0; saltados int := 0; est text;
begin
  if not public.crm_wa_llave_ok(p_llave) then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  select * into c from public.crm_wa_config;
  if c.numero_id <> '' and coalesce(p->>'numero_id','') <> c.numero_id then return jsonb_build_object('otro_numero', true); end if;
  for r in select * from jsonb_array_elements(coalesce(p->'items','[]'::jsonb)) loop
    if r->>'accion' in ('editar','borrar') then
      update public.crm_wa_mensajes set
        texto = case when r->>'accion' = 'borrar' then '' else left(coalesce(r->>'texto',''),4000) end,
        borrado = borrado or r->>'accion' = 'borrar', editado = editado or r->>'accion' = 'editar', leido_at = null
      where id = r->>'original';
      continue;
    end if;
    k := public.crm_phone_key(r->>'telefono'); dir := r->>'direccion';
    if k = '' or coalesce(r->>'id','') = '' or dir not in ('in','out') then saltados := saltados + 1; continue; end if;
    f := to_timestamp((r->>'fecha')::bigint); txt := left(coalesce(r->>'texto',''),4000);
    insert into public.crm_wa_chats(tel_key, telefono, nombre) values (k, r->>'telefono', left(coalesce(r->>'nombre',''),120))
      on conflict (tel_key) do update set nombre = case when excluded.nombre <> '' then excluded.nombre else public.crm_wa_chats.nombre end;
    select estado into est from public.crm_wa_chats where tel_key = k;
    if est = 'ignorar' then saltados := saltados + 1; continue; end if;   -- personales: no se guarda nada
    insert into public.crm_wa_mensajes(id, tel_key, direccion, tipo, texto, fecha, historial)
      values (r->>'id', k, dir, coalesce(r->>'tipo','text'), txt, f, coalesce((r->>'historial')::boolean,false)) on conflict (id) do nothing;
    get diagnostics n = row_count;
    if n = 0 then repetidos := repetidos + 1; continue; end if;
    guardados := guardados + 1;
    update public.crm_wa_chats set updated_at = now(),
      ultimo_in = case when dir = 'in' then greatest(ultimo_in, f) else ultimo_in end,
      ultimo_out = case when dir = 'out' then greatest(ultimo_out, f) else ultimo_out end where tel_key = k;
    pid := public.crm_wa_vincular(k);
    if pid is null then
      if dir = 'in' and est = 'desconocido' and txt ~* '(alquil|departamento|depto|d[uú]plex|propiedad|inmueble|zona ?prop|la voz|marketplace|expensas|garant|dormitorio|braierpropiedades|visita|publicaci[oó]n|aviso)' then
        update public.crm_wa_chats set estado = 'posible' where tel_key = k;
      end if;
    elsif dir = 'out' and not coalesce((r->>'historial')::boolean,false) then
      -- Respuesta en vivo: el lead deja de figurar "sin contestar". El historial no toca a nadie.
      select * into per from public.crm_people where id = pid;
      if not exists (select 1 from public.crm_person_notes where person_id = pid and tipo = 'whatsapp' and created_at > now() - interval '12 hours') then
        insert into public.crm_person_notes(person_id, autor, tipo, texto, created_by)
          values (pid, 'registro', 'whatsapp', case c.quien when 'papa' then 'Bernardo' else 'Uriel' end || ' escribió por WhatsApp.', 'whatsapp');
      end if;
      if per.estado = 'nuevo' or 'sinresp' = any(per.etiquetas) then
        update public.crm_people set estado = case when estado = 'nuevo' then 'contactado' else estado end, etiquetas = array_remove(etiquetas,'sinresp') where id = pid;
      end if;
    end if;
  end loop;
  return jsonb_build_object('guardados', guardados, 'repetidos', repetidos, 'saltados', saltados);
end $$;

-- Lo que falta leer. Los desconocidos no se le muestran a nadie; solo leads y posibles.
create or replace function public.crm_wa_pendientes(p_limite int default 40) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare x record;
begin
  for x in select tel_key from public.crm_wa_chats where person_id is null and estado <> 'ignorar' loop perform public.crm_wa_vincular(x.tel_key); end loop;
  return (select coalesce(jsonb_agg(j),'[]'::jsonb) from (
    select jsonb_build_object('tel_key', c.tel_key, 'estado', c.estado, 'person_id', c.person_id, 'nombre', c.nombre, 'resumen', c.resumen,
      'mensajes', (select jsonb_agg(jsonb_build_object('id',m.id,'de',m.direccion,'tipo',m.tipo,'texto',m.texto,'fecha',m.fecha,'nuevo',m.leido_at is null) order by m.fecha)
        from (select * from public.crm_wa_mensajes where tel_key = c.tel_key order by fecha desc limit 80) m)) j
    from public.crm_wa_chats c where c.estado in ('lead','posible')
      and exists (select 1 from public.crm_wa_mensajes m where m.tel_key = c.tel_key and m.leido_at is null)
    order by greatest(c.ultimo_in, c.ultimo_out) desc limit p_limite) q);
end $$;

-- Guarda lo que se entendió de la charla. Solo completa lo vacío: nunca pisa lo cargado a mano.
-- p_hasta: ids leídos (lo que entró mientras tanto queda para la próxima).
create or replace function public.crm_wa_aplicar(p_key text, p_resumen text, p_campos jsonb, p_ids text[]) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare a public.crm_people%rowtype; d public.crm_people%rowtype; pid uuid; k text; puestos text[] := '{}'; c jsonb := coalesce(p_campos,'{}'::jsonb);
  ok constant text[] := array['interes','busca','busca_zonas','busca_tipos','busca_dorm_min','busca_banos_min','presupuesto_max','presupuesto_moneda','busca_cochera','busca_mascotas'];
begin
  for k in select jsonb_object_keys(c) loop if not (k = any(ok)) then raise exception 'Campo no permitido: %', k; end if; end loop;
  if (c ? 'presupuesto_max') <> (c ? 'presupuesto_moneda') then raise exception 'El presupuesto va con su moneda'; end if;
  select person_id into pid from public.crm_wa_chats where tel_key = p_key;
  if not found then raise exception 'Chat no encontrado'; end if;
  if pid is null and c <> '{}'::jsonb then raise exception 'El chat no tiene lead'; end if;
  if pid is not null and c <> '{}'::jsonb then
    select * into a from public.crm_people where id = pid for update;
    if a.interes <> '' then c := c - 'interes'; end if;
    if a.busca <> '' then c := c - 'busca'; end if;
    if a.busca_zonas <> '{}' then c := c - 'busca_zonas'; end if;
    if a.busca_tipos <> '{}' then c := c - 'busca_tipos'; end if;
    if a.busca_dorm_min is not null then c := c - 'busca_dorm_min'; end if;
    if a.busca_banos_min is not null then c := c - 'busca_banos_min'; end if;
    if a.presupuesto_max is not null then c := c - 'presupuesto_max' - 'presupuesto_moneda'; end if;
    if a.busca_cochera then c := c - 'busca_cochera'; end if;
    if a.busca_mascotas then c := c - 'busca_mascotas'; end if;
    if c <> '{}'::jsonb then
      d := jsonb_populate_record(a, c);
      update public.crm_people set interes=d.interes, busca=d.busca, busca_zonas=d.busca_zonas, busca_tipos=d.busca_tipos, busca_dorm_min=d.busca_dorm_min,
        busca_banos_min=d.busca_banos_min, presupuesto_max=d.presupuesto_max, presupuesto_moneda=d.presupuesto_moneda, busca_cochera=d.busca_cochera, busca_mascotas=d.busca_mascotas where id = pid;
      select array_agg(x) into puestos from jsonb_object_keys(c) x;
      insert into public.crm_person_notes(person_id, autor, tipo, texto, created_by)
        values (pid, 'registro', 'registro', 'Claude completó desde WhatsApp: ' || (select string_agg(e.key || ' = ' || e.value, ', ') from jsonb_each_text(c) e) || '.', 'Claude · WhatsApp');
    end if;
  end if;
  update public.crm_wa_chats set resumen = left(coalesce(p_resumen,''),1200), resumen_at = now(), updated_at = now() where tel_key = p_key;
  update public.crm_wa_mensajes set leido_at = now() where tel_key = p_key and id = any(p_ids);
  return jsonb_build_object('completado', coalesce(to_jsonb(puestos),'[]'::jsonb));
end $$;

-- "No es un cliente": borra lo guardado de ese número y no vuelve a guardar nada suyo.
create or replace function public.crm_wa_ignorar(p_key text) returns void
language plpgsql security definer set search_path to '' as $$
begin
  if not public.is_braier_admin() then raise exception 'Acceso denegado' using errcode = '42501'; end if;
  delete from public.crm_wa_mensajes where tel_key = p_key;
  update public.crm_wa_chats set estado='ignorar', nombre='', resumen='', person_id=null, ultimo_in=null, ultimo_out=null, updated_at=now() where tel_key = p_key;
end $$;

-- Lo de números desconocidos se borra solo a los 7 días.
create or replace function public.crm_wa_limpiar() returns void
language sql security definer set search_path to '' as $$
  delete from public.crm_wa_chats c where c.estado = 'desconocido' and c.updated_at < now() - interval '7 days';
$$;

revoke all on function public.crm_wa_llave_ok(text), public.crm_wa_vincular(text), public.crm_wa_recibir(text,jsonb), public.crm_wa_pendientes(int),
  public.crm_wa_aplicar(text,text,jsonb,text[]), public.crm_wa_limpiar(), public.crm_wa_ignorar(text) from public, anon, authenticated;
grant execute on function public.crm_wa_llave_ok(text), public.crm_wa_recibir(text,jsonb) to service_role;
grant execute on function public.crm_wa_ignorar(text) to authenticated;
