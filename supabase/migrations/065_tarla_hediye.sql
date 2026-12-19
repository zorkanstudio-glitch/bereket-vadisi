-- 065: Eski oyunculara, şimdiye kadar açtıkları her yeni ekin (2. seviye ve sonrası) için 3 tarla kutularına hediye.
alter table public.saves disable trigger user;
update public.saves sv set data = jsonb_set(sv.data, '{box}',
    coalesce(case when jsonb_typeof(sv.data->'box') = 'object' then sv.data->'box' end, '{}')
    || jsonb_build_object('field', coalesce((sv.data->'box'->>'field')::int, 0) + z.n))
from (select s2.id, 3 * (select count(distinct (v->>'lv')::int) from public.game_config g, jsonb_each(g.data->'crops') e(k, v)
          where g.id = 1 and (v->>'lv')::int between 2 and coalesce((s2.data->>'lv')::int, 1)) n
      from public.saves s2) z
where z.id = sv.id and z.n > 0;
alter table public.saves enable trigger user;
