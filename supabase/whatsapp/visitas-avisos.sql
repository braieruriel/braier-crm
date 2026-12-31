-- Visitas acordadas por WhatsApp a la agenda, y aviso (una sola vez) de quién espera respuesta. Lo usa la rutina; la app no puede llamarlas.

-- p: { accion: agendar | mover | cancelar, fecha, quien: uriel | papa, property_id, operation, confirmada, porque }
-- Solo toca visitas que creó esta misma función: una cargada a mano se informa ('a_mano') y no se cambia.
create or replace function public.crm_wa_visita(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path to '' as $$
declare pid uuid; a public.crm_people%rowtype; v public.crm_visitas%rowtype; ac text := coalesce(p->>'accion','agendar'); f timestamptz := nullif(p->>'fecha','')::timestamptz;
  q text := coalesce(nullif(p->>'quien',''),'uriel'); pr text := nullif(p->>'property_id',''); op text := nullif(p->>'operation',''); yo constant text := 'Claude · WhatsApp'; n int; cuando text; nota text; choca boolean := false;
begin
  if ac not in ('agendar','mover','cancelar') then raise exception 'Acción no permitida: %', ac; end if;
  if ac <> 'cancelar' and (f is null or f <= now() or f > now() + interval '60 days') then raise exception 'La fecha tiene que ser futura y dentro de 60 días'; end if;
  if ac = 'cancelar' and btrim(coalesce(p->>'porque','')) = '' then raise exception 'Para cancelar hace falta el porqué'; end if;
  if (pr is null) <> (op is null) then raise exception 'La propiedad va con su operación'; end if;
  select person_id into pid from public.crm_wa_chats where tel_key = p_key and estado = 'lead';
  if pid is null then raise exception 'El chat no tiene lead'; end if;
  select * into a from public.crm_people where id = pid for update;
  if a.estado in ('cerrado','descartado') then raise exception 'El lead está %', a.estado; end if;
  cuando := to_char(f at time zone 'America/Argentina/Cordoba', 'DD/MM HH24:MI');

  if ac = 'agendar' then
    select * into v from public.crm_visitas where person_id = pid and estado = 'agendada' and fecha_hora = f limit 1;
    if found then return jsonb_build_object('ya_estaba', true); end if;
    if exists (select 1 from public.crm_visitas where person_id = pid and estado = 'agendada' and fecha_hora > now() and (property_id is not distinct from pr or property_id is null or pr is null)) then
      raise exception 'Ya tiene una visita agendada: usar mover'; end if;
    choca := exists (select 1 from public.crm_visitas where quien = q and estado = 'agendada' and property_id is distinct from pr and abs(extract(epoch from fecha_hora - f)) < 3600);
    if a.estado in ('nuevo','contactado') then update public.crm_people set estado = 'visita' where id = pid; end if;
    insert into public.crm_visitas(person_id, property_id, operation, fecha_hora, quien, confirmada, created_by) values (pid, pr, op, f, q, coalesce((p->>'confirmada')::boolean, false), yo);
    nota := 'Visita agendada para el ' || cuando || ', según la charla de WhatsApp';
  else
    select count(*) into n from public.crm_visitas where person_id = pid and estado = 'agendada' and fecha_hora > now() and (pr is null or property_id = pr);
    if n <> 1 then return jsonb_build_object('sin_cambios', case when n = 0 then 'no hay visita' else 'hay más de una' end); end if;
    select * into v from public.crm_visitas where person_id = pid and estado = 'agendada' and fecha_hora > now() and (pr is null or property_id = pr) for update;
    if v.created_by <> yo then return jsonb_build_object('a_mano', true, 'fecha', v.fecha_hora); end if;
    if ac = 'mover' then
      if v.fecha_hora = f then return jsonb_build_object('ya_estaba', true); end if;
      choca := exists (select 1 from public.crm_visitas where id <> v.id and quien = v.quien and estado = 'agendada' and property_id is distinct from v.property_id and abs(extract(epoch from fecha_hora - f)) < 3600);
      update public.crm_visitas set fecha_hora = f, confirmada = coalesce((p->>'confirmada')::boolean, false), aviso_vispera = false, aviso_2h = false where id = v.id;
      nota := 'Visita pasada del ' || to_char(v.fecha_hora at time zone 'America/Argentina/Cordoba', 'DD/MM HH24:MI') || ' al ' || cuando || ', según la charla de WhatsApp';
      if a.proxima_auto then
        perform set_config('crm.agenda_auto', 'on', true);
        update public.crm_people set proxima_fecha = f + interval '1 day' where id = pid;
        perform set_config('crm.agenda_auto', 'off', true);
      end if;
    else
      update public.crm_visitas set estado = 'cancelada' where id = v.id;
      nota := 'Visita del ' || to_char(v.fecha_hora at time zone 'America/Argentina/Cordoba', 'DD/MM HH24:MI') || ' cancelada, según la charla de WhatsApp: ' || left(p->>'porque', 200);
    end if;
  end if;
  insert into public.crm_person_notes(person_id, autor, tipo, texto, created_by) values (pid, 'registro', 'registro', nota || '.', yo);
  return jsonb_build_object('hecho', nota, 'choca', choca);
end $$;

-- Quién espera respuesta hace más de p_horas. Se avisa una sola vez por espera: recién vuelve a contar si se le contestó y volvió a escribir.
alter table public.crm_wa_chats add column if not exists espera_avisada_at timestamptz;
create or replace function public.crm_wa_esperan(p_horas int default 12) returns jsonb
language sql stable security definer set search_path to '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('tel_key', c.tel_key, 'nombre', coalesce(p.nombre, ''), 'desde', c.ultimo_in, 'resumen', c.resumen,
      'ultimo', (select left(m.texto, 300) from public.crm_wa_mensajes m where m.tel_key = c.tel_key and m.direccion = 'in' order by m.fecha desc limit 1)) order by c.ultimo_in), '[]'::jsonb)
  from public.crm_wa_chats c left join public.crm_people p on p.id = c.person_id
  where c.estado in ('lead','posible') and c.ultimo_in < now() - make_interval(hours => p_horas)
    and c.ultimo_in > coalesce(c.ultimo_out, '-infinity') and (c.espera_avisada_at is null or c.espera_avisada_at < c.ultimo_out)
    and c.avance <> 'no_interesa'
    and (p.id is null or (p.activo and p.tipo = 'Interesado' and p.estado not in ('cerrado','descartado')))
    and not exists (select 1 from public.crm_person_notes n where n.person_id = c.person_id and n.tipo = 'llamada' and n.created_at > c.ultimo_in)
$$;
create or replace function public.crm_wa_espera_avisada(p_keys text[]) returns int
language sql security definer set search_path to '' as $$
  with x as (update public.crm_wa_chats set espera_avisada_at = now() where tel_key = any(p_keys) returning 1) select count(*)::int from x
$$;
revoke all on function public.crm_wa_visita(text,jsonb), public.crm_wa_esperan(int), public.crm_wa_espera_avisada(text[]) from public, anon, authenticated;
