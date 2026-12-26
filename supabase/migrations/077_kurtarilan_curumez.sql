-- Çürükten kurtarılan ekin (BV, reklam ya da arkadaş canlandırması) bir daha çürümez.
-- Tarlaya 'rv':1 işareti konur; hasat, temizleme ve yeni ekimde silinir.
do $m$
declare src text; fn text;
begin
  -- act
  src := pg_get_functiondef('public.act(jsonb)'::regprocedure);
  if (length(src) - length(replace(src, $q$if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;$q$, ''))) / length($q$if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;$q$) <> 1 then raise exception 'act harvest'; end if;
  src := replace(src, $q$if nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;$q$,
                      $q$if o->>'rv' is null and nowms - (o->>'pt')::bigint >= grow + rot + 3000 then raise exception 'curudu'; end if;$q$);
  if (length(src) - length(replace(src, $q$(o - 'crop' - 'pt' - 'b')$q$, ''))) / length($q$(o - 'crop' - 'pt' - 'b')$q$) <> 1 then raise exception 'act harvest2'; end if;
  src := replace(src, $q$(o - 'crop' - 'pt' - 'b')$q$, $q$(o - 'crop' - 'pt' - 'b' - 'rv')$q$);
  if (length(src) - length(replace(src, $q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;$q$, ''))) / length($q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;$q$) <> 2 then raise exception 'act rev'; end if;
  src := replace(src, $q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;$q$,
                      $q$if o->>'rv' is not null or nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumemis'; end if;$q$);
  if (length(src) - length(replace(src, $q$o || jsonb_build_object('pt', nowms - grow));$q$, ''))) / length($q$o || jsonb_build_object('pt', nowms - grow));$q$) <> 2 then raise exception 'act rev2'; end if;
  src := replace(src, $q$o || jsonb_build_object('pt', nowms - grow));$q$, $q$o || jsonb_build_object('pt', nowms - grow, 'rv', 1));$q$);
  if (length(src) - length(replace(src, $q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;$q$, ''))) / length($q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;$q$) <> 1 then raise exception 'act clean'; end if;
  src := replace(src, $q$if nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;$q$,
                      $q$if o->>'rv' is not null or nowms - (o->>'pt')::bigint < grow + rot - 3000 then raise exception 'curumedi'; end if;$q$);
  if (length(src) - length(replace(src, $q$(o - 'pt' - 'b') || jsonb_build_object('crop', null)$q$, ''))) / length($q$(o - 'pt' - 'b') || jsonb_build_object('crop', null)$q$) <> 1 then raise exception 'act clean2'; end if;
  src := replace(src, $q$(o - 'pt' - 'b') || jsonb_build_object('crop', null)$q$, $q$(o - 'pt' - 'b' - 'rv') || jsonb_build_object('crop', null)$q$);
  if (length(src) - length(replace(src, $q$o || jsonb_build_object('crop', op->>'crop', 'pt', nowms)$q$, ''))) / length($q$o || jsonb_build_object('crop', op->>'crop', 'pt', nowms)$q$) <> 1 then raise exception 'act plant'; end if;
  src := replace(src, $q$o || jsonb_build_object('crop', op->>'crop', 'pt', nowms)$q$, $q$(o - 'rv') || jsonb_build_object('crop', op->>'crop', 'pt', nowms)$q$);
  execute src;

  -- arkadaş canlandırması
  src := pg_get_functiondef('public.revives_guard()'::regprocedure);
  if position($q$elsif nowms - new.pt < grow + rot - 3000 then$q$ in src) = 0 then raise exception 'rg1'; end if;
  src := replace(src, $q$elsif nowms - new.pt < grow + rot - 3000 then$q$, $q$elsif o->>'rv' is not null or nowms - new.pt < grow + rot - 3000 then$q$);
  if position($q$o || jsonb_build_object('pt', nowms - grow))$q$ in src) = 0 then raise exception 'rg2'; end if;
  src := replace(src, $q$o || jsonb_build_object('pt', nowms - grow))$q$, $q$o || jsonb_build_object('pt', nowms - grow, 'rv', 1))$q$);
  execute src;

  -- çürük var mı (bereket kuralı)
  src := pg_get_functiondef('public.bv_has_rot(jsonb,jsonb,bigint)'::regprocedure);
  if position($q$and x->>'pt' is not null$q$ in src) = 0 then raise exception 'hr'; end if;
  src := replace(src, $q$and x->>'pt' is not null$q$, $q$and x->>'pt' is not null and x->>'rv' is null$q$);
  execute src;
end $m$;
revoke execute on function public.act(jsonb) from public, anon;
grant execute on function public.act(jsonb) to authenticated;
