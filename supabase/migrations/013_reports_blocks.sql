-- 013: Kullanıcı içeriği için şikâyet ve engelleme (Google Play kullanıcı içeriği kuralı).
-- Şikâyetler yalnızca oyun sahibine görünür (Supabase panelinden incelenir). Kimin şikâyet ettiği şikâyet edilene gösterilmez.
-- 3 farklı oyuncunun şikâyet ettiği forum mesajı kendiliğinden gizlenir; sahibi incelemeden sonra geri açabilir (hidden = false).
-- Engellenen oyuncunun forum mesajları engelleyene hiç gönderilmez. Kişisel bilgi tutulmaz.

alter table public.forum_posts add column if not exists hidden boolean not null default false;

create table if not exists public.reports (
  id bigint generated always as identity primary key,
  reporter uuid not null default auth.uid() references auth.users on delete cascade,
  target uuid not null references auth.users on delete cascade,      -- şikâyet edilen oyuncu
  post bigint references public.forum_posts on delete cascade,       -- forum mesajıysa
  kind text not null check (kind in ('mesaj', 'ciftlik_adi', 'oyuncu')),
  reason text not null check (reason in ('kufur', 'taciz', 'kisisel', 'spam', 'uygunsuz', 'diger')),
  t timestamptz not null default now(),
  done boolean not null default false                                -- sahibi inceledi
);
create unique index if not exists reports_once on public.reports(reporter, target, coalesce(post, 0));
alter table public.reports enable row level security;
create policy reports_ins on public.reports for insert to authenticated
  with check (reporter = (select auth.uid()) and target <> (select auth.uid()) and done = false);

create table if not exists public.blocks (
  blocker uuid not null default auth.uid() references auth.users on delete cascade,
  blocked uuid not null references auth.users on delete cascade,
  t timestamptz not null default now(),
  primary key (blocker, blocked)
);
alter table public.blocks enable row level security;
create policy blocks_own on public.blocks for all to authenticated
  using (blocker = (select auth.uid())) with check (blocker = (select auth.uid()) and blocked <> (select auth.uid()));

-- şikâyet edilen mesajın sahibi doğru mu, 3 farklı şikâyette mesaj gizlensin
create or replace function public.reports_guard() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.post is not null then
    if not exists (select 1 from public.forum_posts where id = new.post and author = new.target) then
      raise exception 'gecersiz' using errcode = 'P0001';
    end if;
  end if;
  if (select count(*) from public.reports where reporter = new.reporter and t > now() - interval '1 day') >= 30 then
    raise exception 'gunluk_sinir' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger reports_guard before insert on public.reports for each row execute function public.reports_guard();

create or replace function public.reports_hide() returns trigger
  language plpgsql security definer set search_path = '' as $$
begin
  if new.post is not null and (select count(distinct reporter) from public.reports where post = new.post and not done) >= 3 then
    update public.forum_posts set hidden = true where id = new.post;
  end if;
  return null;
end $$;
create trigger reports_hide after insert on public.reports for each row execute function public.reports_hide();
revoke execute on function public.reports_guard(), public.reports_hide() from public, anon, authenticated;

-- forum: gizlenen mesajı yalnızca yazarı görür; engellenen oyuncunun mesajları görünmez
drop policy if exists forum_read on public.forum_posts;
create policy forum_read on public.forum_posts for select to authenticated using (
  (not hidden or author = (select auth.uid()))
  and not exists (select 1 from public.blocks b where b.blocker = (select auth.uid()) and b.blocked = forum_posts.author));
-- oyuncu hidden alanını kendisi değiştiremez
revoke update on public.forum_posts from anon, authenticated;

revoke all on public.reports, public.blocks from anon, authenticated;
grant insert on public.reports to authenticated;
grant select, insert, delete on public.blocks to authenticated;
