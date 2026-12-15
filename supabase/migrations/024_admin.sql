-- 024: Yönetici paneli (site/admin). Yetki yalnızca veritabanında: admins tablosundaki hesaplar adm_* fonksiyonlarını çalıştırabilir.
-- Yönetici eklemek yalnızca SQL ile: insert into public.admins(id) select id from public.accounts where farm = '<çiftlik adı>';
-- Askıya alma: accounts.banned. Askıdaki hesap act, forum ve canlandırma yapamaz (giriş yapabilir, oyun "askıya alındı" der).
-- Her yönetici işlemi admin_log'a yazılır.

create table if not exists public.admins (id uuid primary key references auth.users on delete cascade, t timestamptz not null default now());
alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

create table if not exists public.admin_log (id bigserial primary key, admin uuid, op text not null, target uuid, d jsonb, t timestamptz not null default now());
alter table public.admin_log enable row level security;
revoke all on public.admin_log from anon, authenticated;

alter table public.accounts add column if not exists banned boolean not null default false;

create or replace function public.bv_banned(u uuid) returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select banned from public.accounts where id = u), false);
$$;
revoke execute on function public.bv_banned(uuid) from public, anon, authenticated;

create or replace function public.is_admin() returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where id = auth.uid());
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

create or replace function public.adm_need() returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins where id = auth.uid()) then raise exception 'yetki' using errcode = 'P0001'; end if;
end $$;
revoke execute on function public.adm_need() from public, anon, authenticated;

create or replace function public.adm_log(op text, target uuid, d jsonb) returns void language sql security definer set search_path = '' as $$
  insert into public.admin_log(admin, op, target, d) values (auth.uid(), op, target, d);
$$;
revoke execute on function public.adm_log(text, uuid, jsonb) from public, anon, authenticated;

-- askıya alma: act, forum, canlandırma
do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$  if uid is null then raise exception 'oturum' using errcode = 'P0001'; end if;
$q$;
begin
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'act tanimi beklenen gibi degil'; end if;
  d := replace(d, a1, a1 || $q$  if public.bv_banned(uid) then raise exception 'yasakli' using errcode = 'P0001'; end if;
$q$);
  execute d;
end $do$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

do $do$
declare d text; a1 text := $q$begin
$q$;
begin
  d := pg_get_functiondef('public.forum_guard()'::regprocedure);
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'forum_guard beklenen gibi degil'; end if;
  execute replace(d, a1, a1 || $q$  if public.bv_banned(auth.uid()) then raise exception 'yasakli' using errcode = 'P0001'; end if;
$q$);
  d := pg_get_functiondef('public.revives_guard()'::regprocedure);
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'revives_guard beklenen gibi degil'; end if;
  execute replace(d, a1, a1 || $q$  if public.bv_banned(new.from_id) then raise exception 'yasakli' using errcode = 'P0001'; end if;
$q$);
end $do$;

-- istatistik
create or replace function public.adm_stats() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare td date := public.today_tr(); r jsonb;
begin
  perform public.adm_need();
  select jsonb_build_object(
    'players', (select count(*) from public.accounts),
    'banned', (select count(*) from public.accounts where banned),
    'newToday', (select count(*) from public.accounts where (created_at at time zone 'Europe/Istanbul')::date = td),
    'active24', (select count(*) from public.saves where updated_at > now() - interval '24 hours'),
    'active7', (select count(*) from public.saves where updated_at > now() - interval '7 days'),
    'days', (select jsonb_agg(jsonb_build_object('d', g.d, 'new', (select count(*) from public.accounts where (created_at at time zone 'Europe/Istanbul')::date = g.d),
        'prodPlayers', (select count(*) from public.player_days where day = g.d and prod > 0),
        'prod', (select coalesce(sum(prod), 0) from public.player_days where day = g.d),
        'rev', (select coalesce(sum(rev), 0) from public.player_days where day = g.d)) order by g.d)
      from (select (td - k) as d from generate_series(13, 0, -1) k) g),
    'coins', (select coalesce(sum((data->>'coins')::bigint), 0) from public.saves),
    'bv', (select coalesce(sum((data->>'bv')::bigint), 0) from public.saves),
    'avgLv', (select round(avg((data->>'lv')::int), 1) from public.saves),
    'levels', (select jsonb_object_agg(b, n) from (select least((data->>'lv')::int / 5 * 5, 50)::text b, count(*) n from public.saves group by 1) x),
    'mOpen', (select count(*) from public.market_listings where status = 'open'),
    'mSoldToday', (select count(*) from public.market_listings where status = 'sold' and (done_at at time zone 'Europe/Istanbul')::date = td),
    'mVolToday', (select coalesce(sum(paid), 0) from public.market_listings where status = 'sold' and (done_at at time zone 'Europe/Istanbul')::date = td),
    'rating', (select jsonb_build_object('n', count(*), 'avg', round(avg(s), 2)) from public.ratings),
    'reportsOpen', (select count(*) from public.reports where not done),
    'postsToday', (select count(*) from public.forum_posts where (t at time zone 'Europe/Istanbul')::date = td),
    'giftsToday', (select count(*) from public.gifts where day = td)
  ) into r;
  return r;
end $$;

-- oyuncular
create or replace function public.adm_players(q text default '', lim int default 100) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return coalesce((select jsonb_agg(x order by x->>'seen' desc nulls last) from (
    select jsonb_build_object('id', a.id, 'farm', a.farm, 'name', p.name, 'lv', (s.data->>'lv')::int, 'coins', (s.data->>'coins')::bigint,
      'bv', coalesce((s.data->>'bv')::int, 0), 'seen', s.updated_at, 'created', a.created_at, 'banned', a.banned,
      'admin', exists (select 1 from public.admins m where m.id = a.id),
      'email', exists (select 1 from public.email_links e where e.uid = a.id), 'google', exists (select 1 from public.google_links g where g.uid = a.id),
      'reports', (select count(*) from public.reports r where r.target = a.id and not r.done)) x
    from public.accounts a left join public.players p on p.id = a.id left join public.saves s on s.id = a.id
    where coalesce(q, '') = '' or a.farm ilike '%' || q || '%' or p.name ilike '%' || q || '%'
    order by s.updated_at desc nulls last limit greatest(1, least(coalesce(lim, 100), 500))) y), '[]');
end $$;

create or replace function public.adm_player(u uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s jsonb;
begin
  perform public.adm_need();
  select data into s from public.saves where id = u;
  return jsonb_build_object('inv', coalesce(s->'inv', '{}'), 'stats', coalesce(s->'stats', '{}'), 'ach', coalesce(s->'ach', '{}'),
    'size', s->'size', 'cap', s->'cap', 'style', s->'style', 'daily', s->'daily', 'xp', s->'xp',
    'objs', (select jsonb_object_agg(t, n) from (select o->>'t' t, count(*) n from jsonb_array_elements(coalesce(s->'objs', '[]')) o group by 1) z),
    'days', (select jsonb_agg(jsonb_build_object('d', day, 'prod', prod, 'rev', rev) order by day desc) from (select * from public.player_days where id = u order by day desc limit 14) d),
    'listings', (select count(*) from public.market_listings where seller = u and status = 'open'),
    'log', (select jsonb_agg(jsonb_build_object('op', op, 'd', d, 't', t) order by t desc) from (select * from public.admin_log where target = u order by t desc limit 20) l));
end $$;

create or replace function public.adm_give(u uuid, coins bigint default 0, bv int default 0, item text default null, q int default 0, note text default '') returns jsonb
  language plpgsql security definer set search_path = '' as $$
declare s jsonb; cfg jsonb;
begin
  perform public.adm_need();
  select data into cfg from public.game_config where id = 1;
  select data into s from public.saves where id = u for update;
  if s is null then raise exception 'oyuncu_yok' using errcode = 'P0001'; end if;
  if abs(coalesce(coins, 0)) > 100000000 or abs(coalesce(bv, 0)) > 100000 or abs(coalesce(q, 0)) > 10000 then raise exception 'cok_buyuk' using errcode = 'P0001'; end if;
  if coalesce(coins, 0) <> 0 then s := jsonb_set(s, '{coins}', to_jsonb(greatest(0, (s->>'coins')::bigint + coins))); end if;
  if coalesce(bv, 0) <> 0 then s := jsonb_set(s, '{bv}', to_jsonb(greatest(0, coalesce((s->>'bv')::int, 0) + bv))); end if;
  if item is not null and item <> '' and coalesce(q, 0) <> 0 then
    if cfg->'items'->item is null then raise exception 'urun_yok' using errcode = 'P0001'; end if;
    s := jsonb_set(s, '{inv}', coalesce(s->'inv', '{}') || jsonb_build_object(item, greatest(0, coalesce((s->'inv'->>item)::int, 0) + q)));
  end if;
  perform set_config('bv.rpc', '1', true);
  update public.saves set data = s, updated_at = now() where id = u;
  perform set_config('bv.rpc', '', true);
  perform public.adm_log('give', u, jsonb_build_object('coins', coins, 'bv', bv, 'item', item, 'q', q, 'note', left(coalesce(note, ''), 200)));
  return jsonb_build_object('coins', s->'coins', 'bv', s->'bv', 'inv', s->'inv');
end $$;

create or replace function public.adm_ban(u uuid, on_ boolean, note text default '') returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.adm_need();
  if exists (select 1 from public.admins where id = u) then raise exception 'yonetici' using errcode = 'P0001'; end if;
  update public.accounts set banned = coalesce(on_, false) where id = u;
  if not found then raise exception 'oyuncu_yok' using errcode = 'P0001'; end if;
  if on_ then update public.market_listings set status = 'cancelled', done_at = now() where seller = u and status = 'open'; end if;
  perform public.adm_log(case when on_ then 'ban' else 'unban' end, u, jsonb_build_object('note', left(coalesce(note, ''), 200)));
end $$;

create or replace function public.adm_delete(u uuid, note text default '') returns void language plpgsql security definer set search_path = '' as $$
declare f text;
begin
  perform public.adm_need();
  if exists (select 1 from public.admins where id = u) then raise exception 'yonetici' using errcode = 'P0001'; end if;
  select farm into f from public.accounts where id = u;
  if f is null then raise exception 'oyuncu_yok' using errcode = 'P0001'; end if;
  perform public.adm_log('delete', null, jsonb_build_object('farm', f, 'note', left(coalesce(note, ''), 200)));
  delete from auth.users where id = u;
end $$;

-- şikâyetler ve forum
create or replace function public.adm_reports(all_ boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'reason', r.reason, 't', r.t, 'done', r.done,
      'reporter', r.reporter, 'reporterName', pr.name, 'target', r.target, 'targetName', pt.name, 'targetFarm', at.farm, 'targetBanned', at.banned,
      'post', r.post, 'postTitle', fp.title, 'postBody', fp.body, 'postHidden', fp.hidden) order by r.done, r.t desc)
    from public.reports r left join public.players pr on pr.id = r.reporter left join public.players pt on pt.id = r.target
      left join public.accounts at on at.id = r.target left join public.forum_posts fp on fp.id = r.post
    where all_ or not r.done), '[]');
end $$;

create or replace function public.adm_report_done(rid bigint, done_ boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.adm_need();
  update public.reports set done = coalesce(done_, true) where id = rid;
  perform public.adm_log('report', null, jsonb_build_object('id', rid, 'done', done_));
end $$;

create or replace function public.adm_posts(lim int default 200) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'author', f.author, 'name', p.name, 'farm', a.farm, 'parent', f.parent, 'title', f.title,
      'body', f.body, 't', f.t, 'hidden', f.hidden, 'reports', (select count(*) from public.reports r where r.post = f.id and not r.done)) order by f.t desc)
    from (select * from public.forum_posts order by t desc limit greatest(1, least(coalesce(lim, 200), 1000))) f
      left join public.players p on p.id = f.author left join public.accounts a on a.id = f.author), '[]');
end $$;

create or replace function public.adm_post_hide(pid bigint, hide boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.adm_need();
  update public.forum_posts set hidden = coalesce(hide, true) where id = pid or parent = pid and coalesce(hide, true);
  perform public.adm_log('post', null, jsonb_build_object('id', pid, 'hidden', hide));
end $$;

-- oyun ayarları: game_config bölümleri. Yalnızca var olan bir bölüm, aynı JSON türüyle değiştirilir; version bir artar.
create or replace function public.adm_config() returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return (select jsonb_build_object('data', data, 'doc', doc, 'updated', updated_at) from public.game_config where id = 1);
end $$;

create or replace function public.adm_config_set(sec text, val jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare d jsonb;
begin
  perform public.adm_need();
  select data into d from public.game_config where id = 1 for update;
  if sec is null or sec = 'version' or not (d ? sec) then raise exception 'bolum_yok' using errcode = 'P0001'; end if;
  if jsonb_typeof(val) is distinct from jsonb_typeof(d->sec) then raise exception 'tur' using errcode = 'P0001'; end if;
  perform public.adm_log('config', null, jsonb_build_object('sec', sec, 'old', d->sec));
  d := jsonb_set(d, array[sec], val);
  d := jsonb_set(d, '{version}', to_jsonb(coalesce((d->>'version')::int, 0) + 1));
  update public.game_config set data = d, updated_at = now() where id = 1;
  return jsonb_build_object('version', d->'version');
end $$;

create or replace function public.adm_logs(lim int default 100) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return coalesce((select jsonb_agg(jsonb_build_object('op', l.op, 'd', case when l.op = 'config' then l.d - 'old' else l.d end, 't', l.t, 'admin', pa.name, 'target', a.farm) order by l.t desc)
    from (select * from public.admin_log order by t desc limit greatest(1, least(coalesce(lim, 100), 500))) l
      left join public.players pa on pa.id = l.admin left join public.accounts a on a.id = l.target), '[]');
end $$;

do $do$
declare f text;
begin
  foreach f in array array['adm_stats()', 'adm_players(text, int)', 'adm_player(uuid)', 'adm_give(uuid, bigint, int, text, int, text)', 'adm_ban(uuid, boolean, text)',
    'adm_delete(uuid, text)', 'adm_reports(boolean)', 'adm_report_done(bigint, boolean)', 'adm_posts(int)', 'adm_post_hide(bigint, boolean)',
    'adm_config()', 'adm_config_set(text, jsonb)', 'adm_logs(int)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $do$;
