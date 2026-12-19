-- 059: Birlik kurmak 10.000 altın (game_config > birlik > createCost). Kurma artık act > 'blkur' ile: altın aynı işlemde düşer.
-- Doğrudan bl_create RPC'si kapatıldı (ücretsiz kurma yolu kalmasın).

update public.game_config set data = jsonb_set(data, '{birlik,createCost}', '10000') || jsonb_build_object('version', (data->>'version')::int + 1);

revoke execute on function public.bl_create(text, boolean) from authenticated;

-- İç sürüm: kimin kurduğu parametreyle (act içinden çağrılır)
create or replace function public.bl_create_for(me uuid, ad text, acik boolean) returns bigint language plpgsql set search_path to '' as $$
declare bc jsonb; bid bigint;
begin
  if public.bv_banned(me) then raise exception 'yasakli'; end if;
  select data->'birlik' into bc from public.game_config where id = 1;
  if public.coop_lv(me) < (bc->>'lv')::int then raise exception 'seviye'; end if;
  if public.bl_of(me) is not null then raise exception 'birlik_var'; end if;
  ad := regexp_replace(trim(coalesce(ad, '')), '\s+', ' ', 'g');
  if ad !~ '^[A-Za-zÇĞİÖŞÜçğıöşüÂâÎîÛû0-9 ]{3,20}$' then raise exception 'birlik_adi'; end if;
  if exists(select 1 from public.birlikler where lower(name) = lower(ad)) then raise exception 'birlik_alinmis'; end if;
  insert into public.birlikler(name, leader, cap, acik) values (ad, me, (bc->>'cap0')::int, coalesce(acik, false)) returning id into bid;
  insert into public.birlik_uyeler(birlik, uid) values (bid, me);
  delete from public.birlik_basvuru where uid = me;
  return bid;
end $$;
revoke all on function public.bl_create_for(uuid, text, boolean) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a text := $q$      elsif k = 'blclaim' then
$q$;
begin
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a, $q$      elsif k = 'blkur' then
        cost := coalesce((cfg->'birlik'->>'createCost')::bigint, 0);
        if (s->>'coins')::bigint < cost then raise exception 'altin'; end if;
        x := public.bl_create_for(uid, op->>'ad', coalesce((op->>'acik')::boolean, false));
        s := jsonb_set(s, '{coins}', to_jsonb((s->>'coins')::bigint - cost));
        gres := gres || jsonb_build_array(jsonb_build_object('k', 'blkur', 'id', x, 'c', cost));
$q$ || a);
  execute d;
end $do$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
