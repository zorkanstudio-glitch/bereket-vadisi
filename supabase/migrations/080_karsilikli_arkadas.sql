-- Arkadaşlık karşılıklı: beni listesine ekleyen oyuncular (engellediklerim hariç). Oyun bunları kendi listesine katar;
-- oyuncunun kendi sildikleri (oyun içindeki S.unf listesi) yeniden eklenmez.
create or replace function public.friends_incoming()
returns jsonb language sql stable security definer set search_path to '' as $f$
  select coalesce(jsonb_agg(jsonb_build_object('uid', p.id, 'name', p.name, 'lv', p.lv)), '[]'::jsonb)
  from public.saves s join public.players p on p.id = s.id
  where auth.uid() is not null and s.id <> auth.uid()
    and coalesce(s.data->'friends', '[]'::jsonb) ? auth.uid()::text
    and not exists (select 1 from public.blocks b where b.blocker = auth.uid() and b.blocked = s.id)
$f$;
revoke execute on function public.friends_incoming() from public, anon;
grant execute on function public.friends_incoming() to authenticated;
create index if not exists saves_friends_gin on public.saves using gin ((data->'friends'));
