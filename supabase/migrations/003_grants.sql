revoke execute on function public.idle_day(uuid,int), public.revives_guard(), public.forum_guard(), public.scrub_session_ip(), public.scrub_audit_ip(), public.today_tr() from public, anon, authenticated;
revoke execute on function public.rating_summary(), public.report_prod(int), public.revive_status() from public, anon;
grant execute on function public.rating_summary(), public.report_prod(int), public.revive_status() to authenticated;
