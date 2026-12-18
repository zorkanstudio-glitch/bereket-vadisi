-- 050: Co-op başarımları. Sayaçlar: coop (en az bronzla biten ve ödülü alınan görev), coop_altin (altın kademe), coop_hasat (co-op'a sayılan hasat).
drop function public.coop_add(uuid, text, int);
create function public.coop_add(who uuid, crop text, n int) returns int language plpgsql set search_path to '' as $$
declare cid bigint; Q jsonb; need int; have numeric; inc int; k text; v int; fin boolean := true;
begin
  select c.id, c.quest into cid, Q from public.coops c join public.coop_members m on m.coop = c.id
    where m.uid = who and c.done_at is null and c.ends > now() limit 1;
  if cid is null or not (Q->'i' ? crop) then return 0; end if;
  perform 1 from public.coops where id = cid for update;
  need := (Q->'i'->>crop)::int;
  select coalesce(sum((prog->>crop)::numeric), 0) into have from public.coop_members where coop = cid;
  inc := least(n, greatest(0, need - have)::int);
  if inc <= 0 then return 0; end if;
  update public.coop_members set prog = prog || jsonb_build_object(crop, coalesce((prog->>crop)::int, 0) + inc) where coop = cid and uid = who;
  for k, v in select key, value::int from jsonb_each_text(Q->'i') loop
    select coalesce(sum((prog->>k)::numeric), 0) into have from public.coop_members where coop = cid;
    if have < v then fin := false; end if;
  end loop;
  if fin then update public.coops set done_at = now() where id = cid; end if;
  return inc;
end $$;
revoke all on function public.coop_add(uuid, text, int) from public, anon, authenticated;

do $do$
declare d text := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  a1 text := $q$        perform public.coop_add(uid, o->>'crop', n);
$q$;
  a2 text := $q$        gres := gres || jsonb_build_array(jsonb_build_object('k', 'coop', 'r', tmp));
$q$;
  a text;
begin
  foreach a in array array[a1, a2] loop
    if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'act tanimi beklenen gibi degil: %', a; end if;
  end loop;
  d := replace(d, a1, $q$        x := public.coop_add(uid, o->>'crop', n);
        if x > 0 then s := public.bv_stat(s, 'coop_hasat', x); end if;
$q$);
  d := replace(d, a2, a2 || $q$        if (tmp->>'tier')::int > 0 then s := public.bv_stat(s, 'coop', 1); end if;
        if (tmp->>'tier')::int = 3 then s := public.bv_stat(s, 'coop_altin', 1); end if;
$q$);
  execute d;
end $do$;

revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;

update public.game_config set data = jsonb_set(data, '{ach}', (data->'ach') || $j$[
  {"k": "coop", "n": "Takım oyuncusu", "d": "Co-op görevini en az bronzla bitir", "s": "coop", "ic": "xp", "lv": 30, "t": [1, 5, 15, 30, 60]},
  {"k": "coop_altin", "n": "Altın ekip", "d": "Co-op görevini altın kademeyle bitir", "s": "coop_altin", "ic": "bv", "lv": 30, "t": [1, 3, 10, 20, 40]},
  {"k": "coop_hasat", "n": "Omuz omuza", "d": "Co-op görevine hasat getir", "s": "coop_hasat", "ic": "aycicegi", "lv": 30, "t": [50, 250, 750, 2000, 5000]}
]$j$::jsonb) || jsonb_build_object('version', (data->>'version')::int + 1);
