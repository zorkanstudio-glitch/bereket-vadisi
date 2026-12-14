-- 014: Süreli arkadaş kodu.
-- Oyuncu "Kod üret" düğmesine basınca 6 harfli bir kod alır; kod 5 dakika geçerlidir.
-- Kalıcı players.code artık kimseye gösterilmez (yalnızca iç benzersizlik için kalır).

create table if not exists public.friend_codes (
  owner uuid primary key references auth.users on delete cascade,
  code  text not null unique,
  exp   timestamptz not null
);
alter table public.friend_codes enable row level security;     -- politika yok: tabloya doğrudan erişilmez
revoke all on public.friend_codes from anon, authenticated;

-- Kod arama denemeleri (kaba kuvvetle kod tahminini engeller). Yalnızca zaman tutulur.
create table if not exists public.friend_code_tries (
  u uuid not null references auth.users on delete cascade,
  t timestamptz not null default now()
);
create index if not exists friend_code_tries_u_t on public.friend_code_tries (u, t);
alter table public.friend_code_tries enable row level security;
revoke all on public.friend_code_tries from anon, authenticated;

-- Yeni kod üretir (eskisi geçersiz olur). Cevap: {code, left} — left: kalan saniye.
create or replace function public.friend_code_new() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  a text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  c text; b bytea; i int; last timestamptz; life interval := interval '5 minutes';
begin
  if u is null then raise exception 'oturum' using errcode = 'P0001'; end if;
  select exp - life into last from public.friend_codes where owner = u;
  if last is not null and last > now() - interval '5 seconds' then
    raise exception 'bekle' using errcode = 'P0001';
  end if;
  delete from public.friend_codes where exp < now() - interval '1 day';
  loop
    b := extensions.gen_random_bytes(6); c := '';
    for i in 0..5 loop c := c || substr(a, 1 + get_byte(b, i) % 32, 1); end loop;
    exit when not exists (select 1 from public.friend_codes where code = c);
  end loop;
  insert into public.friend_codes (owner, code, exp) values (u, c, now() + life)
    on conflict (owner) do update set code = excluded.code, exp = excluded.exp;
  return jsonb_build_object('code', c, 'left', extract(epoch from life)::int);
end $$;

-- Oyuncunun hâlâ geçerli kodu (sayfa yenilenince geri sayım sürsün). Yoksa null.
create or replace function public.friend_code_mine() returns jsonb
language sql security definer set search_path = '' stable as $$
  select jsonb_build_object('code', code, 'left', ceil(extract(epoch from exp - now()))::int)
  from public.friend_codes where owner = auth.uid() and exp > now();
$$;

-- Koda göre oyuncu bulur. Dakikada en çok 10 deneme. Süresi geçmiş kod bulunamaz.
create or replace function public.friend_code_find(c text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); r jsonb;
begin
  if me is null then raise exception 'oturum' using errcode = 'P0001'; end if;
  delete from public.friend_code_tries where friend_code_tries.t < now() - interval '1 hour';
  if (select count(*) from public.friend_code_tries where friend_code_tries.u = me and friend_code_tries.t > now() - interval '1 minute') >= 10 then
    raise exception 'bekle' using errcode = 'P0001';
  end if;
  insert into public.friend_code_tries (u) values (me);
  select jsonb_build_object('uid', p.id, 'name', p.name, 'lv', p.lv) into r
    from public.friend_codes f join public.players p on p.id = f.owner
   where f.code = upper(trim(c)) and f.exp > now();
  if r is not null and (r->>'uid')::uuid = me then raise exception 'kendi_kodun' using errcode = 'P0001'; end if;
  return r;
end $$;

revoke all on function public.friend_code_new(), public.friend_code_mine(), public.friend_code_find(text) from public, anon;
grant execute on function public.friend_code_new(), public.friend_code_mine(), public.friend_code_find(text) to authenticated;

-- Kalıcı kod okunamaz, değiştirilemez.
revoke select, update on public.players from anon, authenticated;
grant select (id, name, farm, lv, t) on public.players to anon, authenticated;
grant update (name, lv, t) on public.players to authenticated;
