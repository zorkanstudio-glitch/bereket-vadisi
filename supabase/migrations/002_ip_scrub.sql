-- Forum: telefon numarası ve e-posta içeren mesaj sunucuda da reddedilir.
create or replace function public.forum_guard() returns trigger language plpgsql set search_path = '' as $$
declare txt text := coalesce(new.title,'') || ' ' || new.body;
begin
  if txt ~* '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}' or txt ~ '([0-9][ .()/-]?){10,}' then
    raise exception 'kisisel_bilgi' using errcode = 'P0001';
  end if;
  new.t := now();
  return new;
end $$;
create trigger forum_guard before insert on public.forum_posts for each row execute function public.forum_guard();

-- IP adresi tutulmaz: Supabase Auth'un oturum ve denetim kayıtlarına yazdığı IP ve tarayıcı bilgisi yazılırken silinir.
create or replace function public.scrub_session_ip() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.ip := null; new.user_agent := null; return new; end $$;
create or replace function public.scrub_audit_ip() returns trigger language plpgsql security definer set search_path = '' as $$
begin new.ip_address := ''; return new; end $$;
create trigger scrub_ip before insert or update on auth.sessions for each row execute function public.scrub_session_ip();
create trigger scrub_ip before insert or update on auth.audit_log_entries for each row execute function public.scrub_audit_ip();
