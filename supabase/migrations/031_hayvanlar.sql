-- 031: Hayvanlar tek tek. Yem fabrikası, kümes, ahır ve ağıl kalkar.
-- inek: 1 kare, koyun: bir karede 2 (mini 2, yarım kare), tavuk: bir karede 4 (mini 4, çeyrek kare).
-- Hayvanlar yem istemez; ağaç gibi kendiliğinden ürün verir (fruit/ft), ürün çürümez (fr çok büyük). Toplama: act pick.
-- mini değeri bir karedeki adettir (1 eski yazım = 4). Bir karede yalnızca aynı adetli küçük nesneler durur.
-- Kaldırılan yapıların sahiplerine alış fiyatı tam iade edilir.

-- 1) yapılandırma
update public.game_config set data = jsonb_set(jsonb_set(jsonb_set(data,
  '{buildings}', ((data->'buildings') - 'yem' - 'kumes' - 'ahir' - 'agil') || jsonb_build_object(
    'tavuk', jsonb_build_object('n','Tavuk','d','2 saatte bir yumurta verir. Bir kareye 4 tavuk sığar','cat','animal','an','tavuk','w',1,'h',1,'H',14,'c',60,'lv',5,'xp',2,'max',12,'mini',4,'fruit','yumurta','ft',7200,'fr',315360000,'fq',1,'fxp',1),
    'koyun', jsonb_build_object('n','Koyun','d','8 saatte bir yün verir. Bir kareye 2 koyun sığar','cat','animal','an','koyun','w',1,'h',1,'H',20,'c',400,'lv',13,'xp',4,'max',6,'mini',2,'fruit','yun','ft',28800,'fr',315360000,'fq',1,'fxp',4),
    'inek', jsonb_build_object('n','İnek','d','2 saatte bir süt verir','cat','animal','an','inek','pet',1,'w',1,'h',1,'H',40,'c',300,'lv',9,'xp',3,'max',4,'fruit','sut','ft',7200,'fr',315360000,'fq',1,'fxp',2))),
  '{order,items}', (select jsonb_agg(v) from jsonb_array_elements(data->'order'->'items') v where v #>> '{}' not in ('tavukyemi','inekyemi','koyunyemi'))),
  '{order,buildings}', (select jsonb_agg(v) from jsonb_array_elements(data->'order'->'buildings') v where v #>> '{}' not in ('yem','kumes','ahir','agil')) || '["tavuk","koyun","inek"]'::jsonb),
  updated_at = now()
where id = 1;

-- 2) kaldırılan yapılar: tam iade, nesneler silinir
do $m$
declare r record; refund bigint; cfgc jsonb := '{"yem":120,"kumes":200,"ahir":500,"agil":900}';
begin
  perform set_config('bv.rpc', '1', true);
  for r in select id, data from public.saves where data->'objs' @? '$[*] ? (@.t == "yem" || @.t == "kumes" || @.t == "ahir" || @.t == "agil")' for update loop
    select coalesce(sum((cfgc->>(e->>'t'))::bigint), 0) into refund from jsonb_array_elements(r.data->'objs') e where cfgc ? (e->>'t');
    update public.saves set data = jsonb_set(jsonb_set(r.data, '{objs}',
        coalesce((select jsonb_agg(e) from jsonb_array_elements(r.data->'objs') e where not cfgc ? (e->>'t')), '[]')),
        '{coins}', to_jsonb((r.data->>'coins')::bigint + refund)), updated_at = now()
      where id = r.id;
  end loop;
  perform set_config('bv.rpc', '', true);
end $m$;

-- 3) karedeki boş yer (türe göre): mini 2 ise 2 yer, değilse 4 yer; farklı adetli küçük nesne varsa yer yok
create or replace function public.bv_slot(s jsonb, cfg jsonb, t text, x int, y int, ignore int) returns int
language sql immutable set search_path = '' as $$
  with m as (
    select e, case when (cfg->'buildings'->(e->>'t')->>'mini')::int = 2 then 2 else 4 end cap
    from jsonb_array_elements(coalesce(s->'objs', '[]')) e
    where coalesce((e->>'id')::int, -1) <> coalesce(ignore, -2) and cfg->'buildings'->(e->>'t')->>'mini' is not null
      and (e->>'x')::int = x and (e->>'y')::int = y),
  c as (select case when (cfg->'buildings'->t->>'mini')::int = 2 then 2 else 4 end cap)
  select k from generate_series(0, (select cap from c) - 1) k
  where not exists (select 1 from m where m.cap <> (select cap from c))
    and not exists (select 1 from m where coalesce((m.e->>'s')::int, 0) = k)
  order by k limit 1 $$;
revoke execute on function public.bv_slot(jsonb, jsonb, text, int, int, int) from public, anon, authenticated;

do $m$
declare d text := pg_get_functiondef('public.bv_canplace(jsonb,jsonb,text,integer,integer,integer,integer)'::regprocedure); d0 text := d;
begin
  d := replace(d, 'return public.bv_slot(s, cfg, x, y, ignore) is not null;', 'return public.bv_slot(s, cfg, t, x, y, ignore) is not null;');
  if d = d0 then raise exception 'bv_canplace yaması tutmadı'; end if;
  execute d;
end $m$;

-- 4) act: hayvan satın alma, yer, ürün zamanı, satma
do $m$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure); d0 text;
begin
  d0 := d; d := replace(d, $a$not in ('farm', 'bld', 'dec', 'tree') or op->>'t' = 'cit'$a$, $a$not in ('farm', 'bld', 'dec', 'tree', 'animal') or op->>'t' = 'cit'$a$);
  if d = d0 then raise exception 'act buy kategori yaması tutmadı'; end if;
  d0 := d; d := replace(d, $a$if b->>'cat' = 'tree' then o := o || jsonb_build_object('pt', nowms); end if;$a$, $a$if b->>'fruit' is not null then o := o || jsonb_build_object('pt', nowms); end if;$a$);
  if d = d0 then raise exception 'act buy pt yaması tutmadı'; end if;
  d0 := d; d := replace(d, $a$o := o || jsonb_build_object('s', public.bv_slot(s, cfg, x, y, null));$a$, $a$o := o || jsonb_build_object('s', public.bv_slot(s, cfg, op->>'t', x, y, null));$a$);
  if d = d0 then raise exception 'act buy slot yaması tutmadı'; end if;
  d0 := d; d := replace(d, $a$o := o || jsonb_build_object('s', public.bv_slot(s, cfg, x, y, (o->>'id')::int));$a$, $a$o := o || jsonb_build_object('s', public.bv_slot(s, cfg, o->>'t', x, y, (o->>'id')::int));$a$);
  if d = d0 then raise exception 'act move slot yaması tutmadı'; end if;
  d0 := d; d := replace(d, $a$elsif b->>'cat' in ('dec', 'tree') then$a$, $a$elsif b->>'cat' in ('dec', 'tree', 'animal') then$a$);
  if d = d0 then raise exception 'act del yaması tutmadı'; end if;
  execute d;
end $m$;
