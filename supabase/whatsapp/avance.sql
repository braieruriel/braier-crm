-- Avance del lead según la charla de WhatsApp y alta de los que escriben y no están cargados. Lo usa la rutina; la app solo lee.
alter table public.crm_wa_chats
  add column if not exists avance text not null default '',
  add column if not exists avance_motivo text not null default '',
  add column if not exists avance_at timestamptz;
do $$ begin
  alter table public.crm_wa_chats add constraint crm_wa_chats_avance_check check (avance in ('','interesado','pensando','frio','no_interesa','complicado'));
exception when duplicate_object then null; end $$;

-- p: { avance, motivo, estado, porque, accion, fecha }. Todo opcional.
-- El estado solo avanza (nuevo, contactado, visita) o pasa a descartado con el porqué. Nunca pone "cerrado" ni toca lo cerrado o descartado.
-- La próxima acción puesta a mano y todavía no vencida se respeta. Cada cambio queda anotado con antes y después.
create or replace function public.crm_wa_avance(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare pid uuid; a public.crm_people%rowtype; est text := coalesce(p->>'estado',''); acc text := left(btrim(coalesce(p->>'accion','')),160); f timestamptz;
  ord constant text[] := array['nuevo','contactado','visita']; hechos text[] := '{}';
begin
  select person_id into pid from public.crm_wa_chats where tel_key = p_key;
  if pid is null then raise exception 'El chat no tiene lead'; end if;
  if est not in ('','contactado','visita','descartado') then raise exception 'Estado no permitido: %', est; end if;
  if est = 'descartado' and btrim(coalesce(p->>'porque','')) = '' then raise exception 'Para descartar hace falta el porqué'; end if;
  if (acc = '') <> (coalesce(p->>'fecha','') = '') then raise exception 'La próxima acción va con su fecha'; end if;
  if p ? 'avance' then
    update public.crm_wa_chats set avance = p->>'avance', avance_motivo = left(coalesce(p->>'motivo',''),200), avance_at = now(), updated_at = now() where tel_key = p_key;
  end if;
  select * into a from public.crm_people where id = pid for update;
  if a.estado in ('cerrado','descartado') or a.tipo <> 'Interesado' or 'problema' = any(a.etiquetas) then return jsonb_build_object('sin_cambios', true); end if;
  if est = 'descartado' or (est <> '' and array_position(ord, est) > array_position(ord, a.estado)) then
    update public.crm_people set estado = est where id = pid;
    hechos := hechos || ('Estado: ' || a.estado || ' → ' || est || case when btrim(coalesce(p->>'porque','')) <> '' then ' (' || left(p->>'porque',200) || ')' else '' end);
  end if;
  if acc <> '' and est <> 'descartado' and (a.proxima_auto or a.proxima_fecha is null or a.proxima_fecha <= now()) then
    f := (p->>'fecha')::timestamptz;
    perform set_config('crm.agenda_auto', 'on', true);
    update public.crm_people set proxima_accion = acc, proxima_fecha = f, proxima_auto = true where id = pid;
    perform set_config('crm.agenda_auto', 'off', true);
    hechos := hechos || ('Próxima acción: ' || acc);
  end if;
  if hechos <> '{}' then
    insert into public.crm_person_notes(person_id, autor, tipo, texto, created_by) values (pid, 'registro', 'registro', 'Claude, según la charla de WhatsApp. ' || array_to_string(hechos, '. ') || '.', 'Claude · WhatsApp');
  end if;
  return jsonb_build_object('hecho', to_jsonb(hechos));
end $$;

-- Carga como lead a quien escribió y no estaba. Si el teléfono ya está cargado (Zona Prop, La Voz, web), se une a esa ficha y no crea otra.
create or replace function public.crm_wa_crear_lead(p_key text, p_nombre text, p_origen text, p_interes text default '', p_nota text default '', p_property_id text default null, p_operation text default null) returns uuid
language plpgsql security definer set search_path to '' as $$
declare c public.crm_wa_chats%rowtype; pid uuid; desde timestamptz;
begin
  select * into c from public.crm_wa_chats where tel_key = p_key for update;
  if not found or c.estado = 'ignorar' then raise exception 'Chat no encontrado'; end if;
  if p_origen not in ('ZonaProp','Marketplace','Web','La Voz','WhatsApp Business') then raise exception 'Origen no permitido: %', p_origen; end if;
  pid := public.crm_wa_vincular(p_key);
  if pid is not null then return pid; end if;
  if exists (select 1 from public.crm_people where public.crm_phone_key(telefono) = p_key) then raise exception 'Ese teléfono está en una ficha archivada'; end if;
  select min(fecha) into desde from public.crm_wa_mensajes where tel_key = p_key and direccion = 'in';
  insert into public.crm_people(nombre, telefono, origen, interes, notas, estado, responsable, etiquetas, created_by, created_at)
    values (left(coalesce(nullif(btrim(p_nombre),''),'Sin nombre'),120), c.telefono, p_origen, coalesce(p_interes,''), left(coalesce(p_nota,''),500),
      case when c.ultimo_out is null then 'nuevo' else 'contactado' end, (select quien from public.crm_wa_config),
      case when c.ultimo_out is null then '{sinresp}'::text[] else '{}'::text[] end, 'whatsapp', coalesce(desde, now())) returning id into pid;
  if p_property_id is not null and p_operation is not null then
    insert into public.crm_person_offers(person_id, property_id, operation) select pid, p_property_id, p_operation
      where not exists (select 1 from public.crm_person_offers where person_id = pid and property_id = p_property_id and operation = p_operation);
  end if;
  perform public.crm_wa_vincular(p_key);
  return pid;
end $$;
revoke all on function public.crm_wa_avance(text,jsonb), public.crm_wa_crear_lead(text,text,text,text,text,text,text) from public, anon, authenticated;
