-- 032: Bize ulaşın. Oyuncu Ayarlar'dan öneri, istek, şikâyet, destek, hata bildirimi gönderir.
-- Oyuncu yalnızca kendi mesajlarını ve yanıtları görür. Yönetici panelden okur, yanıtlar, kapatır.

create table if not exists public.contact (
  id bigserial primary key,
  uid uuid not null default auth.uid() references auth.users on delete cascade,
  kind text not null check (kind in ('oneri', 'istek', 'sikayet', 'destek', 'hata', 'diger')),
  body text not null check (char_length(body) between 5 and 2000),
  app text check (char_length(app) <= 120),
  t timestamptz not null default now(),
  reply text, reply_t timestamptz, seen boolean not null default true, done boolean not null default false
);
create index if not exists contact_uid on public.contact(uid, t desc);
create index if not exists contact_open on public.contact(done, t desc);
alter table public.contact enable row level security;
create policy contact_read on public.contact for select to authenticated using (uid = (select auth.uid()));
create policy contact_ins on public.contact for insert to authenticated with check (uid = (select auth.uid()));
grant select, insert on public.contact to authenticated;
grant usage on sequence public.contact_id_seq to authenticated;

-- ekleme bekçisi: kimlik, alanlar ve günlük sınır (10) sunucuda
create or replace function public.contact_guard() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if public.bv_banned((select auth.uid())) then raise exception 'yasakli' using errcode = 'P0001'; end if;
  new.uid := (select auth.uid()); new.t := now(); new.reply := null; new.reply_t := null; new.seen := true; new.done := false;
  new.body := btrim(new.body);
  if char_length(new.body) < 5 then raise exception 'kisa' using errcode = 'P0001'; end if;
  if (select count(*) from public.contact where uid = new.uid and t > now() - interval '1 day') >= 10 then
    raise exception 'gunluk_sinir_mesaj' using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists contact_guard on public.contact;
create trigger contact_guard before insert on public.contact for each row execute function public.contact_guard();

-- oyuncu yanıtı gördü
create or replace function public.msg_seen() returns void language sql security definer set search_path = '' as $$
  update public.contact set seen = true where uid = (select auth.uid()) and not seen $$;
revoke execute on function public.msg_seen() from public, anon;
grant execute on function public.msg_seen() to authenticated;

-- yönetici
create or replace function public.adm_msgs(all_ boolean default false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.adm_need();
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'uid', m.uid, 'name', p.name, 'farm', a.farm, 'lv', p.lv, 'kind', m.kind, 'body', m.body,
      'app', m.app, 't', m.t, 'reply', m.reply, 'reply_t', m.reply_t, 'seen', m.seen, 'done', m.done) order by m.done, m.t desc)
    from (select * from public.contact where all_ or not done order by t desc limit 500) m
      left join public.players p on p.id = m.uid left join public.accounts a on a.id = m.uid), '[]');
end $$;

create or replace function public.adm_msg_reply(mid bigint, txt text) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.adm_need();
  if txt is null or char_length(btrim(txt)) = 0 then raise exception 'bos' using errcode = 'P0001'; end if;
  update public.contact set reply = left(btrim(txt), 2000), reply_t = now(), seen = false, done = true where id = mid;
  perform public.adm_log('msg', null, jsonb_build_object('id', mid, 'reply', true));
end $$;

create or replace function public.adm_msg_done(mid bigint, done_ boolean) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.adm_need();
  update public.contact set done = coalesce(done_, true) where id = mid;
  perform public.adm_log('msg', null, jsonb_build_object('id', mid, 'done', done_));
end $$;

do $do$
declare f text;
begin
  foreach f in array array['adm_msgs(boolean)', 'adm_msg_reply(bigint, text)', 'adm_msg_done(bigint, boolean)'] loop
    execute format('revoke execute on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $do$;

-- özet sayfasında açık mesaj sayısı
do $m$
declare d text := pg_get_functiondef('public.adm_stats()'::regprocedure); d0 text := d;
begin
  d := regexp_replace(d, $a$'reportsOpen',$a$, $a$'msgsOpen', (select count(*) from public.contact where not done), 'reportsOpen',$a$);
  if d = d0 then raise exception 'adm_stats yaması tutmadı'; end if;
  execute d;
end $m$;
