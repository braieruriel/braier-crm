-- A quién ofrecerle una propiedad que entra, vuelve a estar disponible o baja de precio. Solo lee y avisa: no manda nada. Lo usa la rutina de WhatsApp.
create table if not exists public.crm_ofertas_vistas (
  property_id text not null, operation text not null, disponible boolean not null, precio numeric, moneda text, vista_at timestamptz not null default now(),
  primary key (property_id, operation));
alter table public.crm_ofertas_vistas enable row level security;
revoke all on public.crm_ofertas_vistas from public, anon, authenticated;

create or replace view public.crm_ofertas_ahora with (security_invoker = true) as
  select d.property_id, d.operation, coalesce(nullif(bp.commercial_offers->d.operation->>'title',''), bp.title) as titulo, d.tipo, d.zona, d.dormitorios,
    bp.published and not coalesce(bp.catalog_archived, false) and coalesce(bp.commercial_offers->d.operation->>'commercial_status', bp.commercial_status) = 'Disponible' as disponible,
    pr.amount as precio, pr.currency as moneda
  from public.crm_offer_details d join public.braier_properties bp on bp.id = d.property_id
  cross join lateral public.crm_parse_price(bp.commercial_offers->d.operation->>'price_label') pr;
revoke all on public.crm_ofertas_ahora from public, anon, authenticated;

-- Novedades y candidatos: los cruces del CRM (cruce) y quienes consultaron por algo del mismo tipo y barrio, o tipo y dormitorios (parecida).
create or replace function public.crm_ofrecer_novedades() returns jsonb
language sql stable security definer set search_path to '' as $$
  with nov as (
    select a.*, case when v.property_id is null then 'nueva' when not v.disponible then 'volvió a estar disponible' else 'bajó de precio' end as porque, v.precio as antes
    from public.crm_ofertas_ahora a left join public.crm_ofertas_vistas v using (property_id, operation)
    where a.disponible and (v.property_id is null or not v.disponible or (a.moneda = v.moneda and a.precio < v.precio))),
  cand as (
    select n.property_id, n.operation, m.person_id, 'cruce: ' || m.motivo as via from nov n join public.crm_matches m on m.property_id = n.property_id and m.operation = n.operation and m.estado <> 'descartado'
    union all
    select n.property_id, n.operation, o.person_id, 'consultó por ' || b.titulo from nov n
      join public.crm_ofertas_ahora b on b.operation = n.operation and b.property_id <> n.property_id and b.tipo = n.tipo and b.tipo <> ''
        and ((b.zona = n.zona and b.zona <> '') or (b.dormitorios = n.dormitorios and b.dormitorios <> ''))
      join public.crm_person_offers o on o.property_id = b.property_id and o.operation = b.operation),
  uno as (
    select c.property_id, c.operation, p.id, p.nombre, p.estado, p.origen, p.created_at, w.avance, w.resumen, string_agg(distinct c.via, '; ') as via
    from cand c join public.crm_people p on p.id = c.person_id left join public.crm_wa_chats w on w.person_id = p.id
    where p.activo and p.tipo = 'Interesado' and p.estado not in ('cerrado','descartado') and not ('problema' = any(p.etiquetas)) and p.posible_duplicado_de is null
      and not exists (select 1 from public.crm_person_offers y where y.person_id = p.id and y.property_id = c.property_id and y.operation = c.operation)
    group by 1,2,3,4,5,6,7,8,9)
  select coalesce(jsonb_agg(jsonb_build_object('property_id', n.property_id, 'operation', n.operation, 'titulo', n.titulo, 'porque', n.porque, 'precio', n.precio, 'antes', n.antes, 'moneda', n.moneda,
    'candidatos', (select coalesce(jsonb_agg(to_jsonb(u) - 'property_id' - 'operation' order by u.created_at desc), '[]'::jsonb)
      from (select * from uno x where x.property_id = n.property_id and x.operation = n.operation order by (x.via like '%cruce%') desc, x.created_at desc limit 40) u))), '[]'::jsonb) from nov n
$$;
create or replace function public.crm_ofrecer_vistas() returns int
language sql security definer set search_path to '' as $$
  with x as (insert into public.crm_ofertas_vistas(property_id, operation, disponible, precio, moneda) select property_id, operation, disponible, precio, moneda from public.crm_ofertas_ahora
    on conflict (property_id, operation) do update set disponible = excluded.disponible, precio = excluded.precio, moneda = excluded.moneda, vista_at = now() returning 1) select count(*)::int from x
$$;
revoke all on function public.crm_ofrecer_novedades(), public.crm_ofrecer_vistas() from public, anon, authenticated;
