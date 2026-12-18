"""Steve: NPC vitrin çiftliği. 36x36, her şeyden biraz. Çıktı: supabase/steve_snap.json"""
import json, random, pathlib
random.seed(250)
objs, occ, fences = [], set(), []
nid = [1]
SZ = {'ev': (3, 3), 'ambar': (2, 2), 'pano': (2, 1), 'firin': (2, 2), 'mandira': (2, 2), 'dokuma': (2, 2), 'havuz': (2, 2), 'cardak': (2, 2), 'cik_selale': (2, 2), 'recel': (2, 2), 'sikma': (2, 2), 'salca': (2, 2), 'balon': (2, 2), 'saat_kulesi': (2, 2)}
def add(t, x, y, **ex):
    w, h = SZ.get(t, (1, 1))
    if 'mini' not in ex:
        for i in range(w):
            for j in range(h):
                assert (x + i, y + j) not in occ, (t, x, y)
                occ.add((x + i, y + j))
    ex.pop('mini', None)
    o = {'id': nid[0], 't': t, 'x': x, 'y': y}; o.update(ex); objs.append(o); nid[0] += 1
def pen(x0, y0, x1, y1, gap=None):  # tiles x0..x1, y0..y1 etrafına çit; gap: ('a'|'b', x, y) boş kalır
    for x in range(x0, x1 + 1):
        fences.append(f'a:{x}:{y0}'); fences.append(f'a:{x}:{y1 + 1}')
    for y in range(y0, y1 + 1):
        fences.append(f'b:{x0}:{y}'); fences.append(f'b:{x1 + 1}:{y}')
    if gap: fences.remove(gap)

# Ev, ambar, pano
add('ev', 16, 15); add('ambar', 20, 15); add('pano', 20, 18)
# Üretim binaları (arka)
add('firin', 15, 11); add('mandira', 18, 11); add('dokuma', 21, 11)
add('odun', 14, 12)
# Hayvanlar: tavuk (bir karede 4), koyun (2), inek (1)
for i in range(3):
    for s in range(4): add('tavuk', 9 + i, 9, s=s, g=1.05 if (i + s) % 2 == 0 else 0.4, mini=1)
    occ.add((9 + i, 9))
add('balya_sari', 9, 8); add('balya_kirmizi', 11, 8); add('kus_evi', 10, 8)
pen(9, 8, 11, 9, 'a:10:10')
for i in range(3):
    for s in range(2): add('koyun', 9 + i, 13, s=s, g=1.05 if s == 0 else 0.5, mini=1)
    occ.add((9 + i, 13))
add('balya_mavi', 9, 12); add('balya_yesil', 10, 12); add('balya_mor', 11, 12)
pen(9, 12, 11, 13, 'a:10:14')
for i, t in enumerate(['inek', 'inek', 'inek', 'inek']): add(t, 13 + i % 2, 7 + i // 2, g=1.05 if i % 2 == 0 else 0.6)
add('inek_cik', 15, 7, g=1.05); add('inek_cil', 15, 8, g=1.05)
pen(13, 7, 15, 8, 'b:13:8')
# Tarlalar: her sıra bir ekin, 8 tarla
CROPS = ['bugday', 'cilek', 'ahududu', 'yabanmersini', 'soya', 'havuc', 'bogurtlen', 'aycicegi', 'misir', 'domates']
for r, c in enumerate(CROPS):
    for i in range(8): add('field', 4 + i, 19 + r, crop=c, g=1.02 if i != 3 else 0.5)
add('korkuluk', 12, 21); add('korkuluk', 3, 26); add('el_arabasi', 12, 25); add('fici', 12, 23)
# Meyve bahçesi: her sütun bir ağaç türü
TREES = ['ag_elma', 'ag_armut', 'ag_kiraz', 'ag_seftali', 'ag_erik', 'ag_portakal', 'ag_nar', 'ag_zeytin']
for i, t in enumerate(TREES):
    for j in range(4): add(t, 25 + i, 6 + j, g=1.05)
pen(25, 4, 32, 9, 'b:25:8')
add('ruzgar_gulu', 24, 6); add('kus_evi', 24, 10)
# Bahçe: önde göl, çardak, çeşme, banklar
add('havuz', 20, 22); add('cardak', 24, 21); add('cesme', 18, 20)
add('bank', 22, 22); add('bank', 23, 25); add('kus_banyosu', 19, 23); add('kus_evi', 22, 25)
add('posta', 15, 19); add('fener', 15, 20); add('fener', 19, 19); add('kuyu', 23, 16)
add('cik_selale', 26, 15); add('heykel', 24, 18)
for x in range(16, 19): add('cicek', x, 18)
for y in range(15, 18): add('cicek', 15, y)
for p in [(17, 21), (18, 22), (21, 20), (26, 24), (25, 23), (27, 18)]: add('cicek', *p)
add('odun', 22, 14); add('fici', 23, 14)
# Önde çiçek bahçesi, ikinci gölet ve koru
for x in range(16, 23):
    for y in range(26, 30):
        if (x + y) % 2 == 0 and (x, y) != (19, 28): add('cicek', x, y)
add('kus_banyosu', 19, 28); add('fener', 16, 25); add('fener', 21, 25); add('fener', 16, 30); add('fener', 22, 30)
add('havuz', 27, 27); add('bank', 26, 26); add('bank', 29, 28); add('kus_evi', 27, 26)
add('ruzgar_gulu', 13, 29); add('balya_sari', 13, 30); add('balya_kirmizi', 14, 30); add('korkuluk', 12, 31)
for p in [(29, 13), (30, 14), (31, 13), (32, 15), (30, 18), (31, 20), (32, 17), (29, 21), (28, 31), (30, 30), (31, 32), (25, 31), (15, 32), (24, 30)]:
    add('wtree', *p)
for p in [(29, 16), (31, 22), (27, 30), (17, 32), (23, 31), (29, 24)]:
    add('cali', *p)
# --- 21-40. seviye eklentileri ---
add('recel', 24, 11); add('sikma', 27, 11); add('salca', 30, 11); add('tas_firin', 14, 13)
for i, t in enumerate(['ag_incir', 'ag_limon', 'ag_ceviz', 'ag_fistik']):
    for dx in range(2):
        for j in range(2): add(t, 25 + 2 * i + dx, 4 + j, g=1.05)
for r, c in enumerate(['kabak', 'pamuk', 'biber', 'karpuz', 'patates', 'cay']):
    for i in range(8): add('field', 4 + i, 29 + r, crop=c, g=1.02 if i != 5 else 0.5)
add('traktor', 12, 27)
for p in [(23, 27), (23, 29), (24, 28)]: add('kovan', *p, g=1.05)
for i in range(3):
    for s_ in range(2): add('keci', 9 + i, 16, s=s_, g=1.05 if s_ == 0 else 0.5, mini=1)
    occ.add((9 + i, 16))
add('bal_kabagi', 9, 17); add('kopek_kulubesi', 10, 17); add('bal_kabagi', 11, 17)
pen(9, 16, 11, 17, 'a:10:18')
for i in range(3):
    for s_ in range(2):
        for j in range(2): add('alpaka', 5 + i, 15 + j, s=s_, g=1.05 if s_ == 0 else 0.6, mini=1)
for i in range(3):
    for j in range(2): occ.add((5 + i, 15 + j))
pen(5, 15, 7, 16, 'a:6:17')
for x, y in [(30, 26), (31, 26), (30, 27), (31, 27)]:
    for s_ in range(4): add('ordek', x, y, s=s_, g=1.05 if (x + s_) % 2 else 0.4, mini=1)
    occ.add((x, y))
add('salincak', 13, 22); add('kamp_atesi', 28, 22); add('gul_kemeri', 19, 25); add('bisiklet', 14, 20)
add('guvercinlik', 23, 18); add('tabela', 14, 18); add('su_pompasi', 24, 16); add('balon', 12, 15)
add('hamak', 27, 23); add('tas_kopru', 26, 29); add('gunes_saati', 19, 21); add('cicek_kulesi', 17, 23)
add('mini_sera', 13, 19); add('su_carki', 22, 23); add('kopek_kulubesi', 19, 17); add('saat_kulesi', 27, 13)
# Kenarlarda yabani ağaç, çalı, kaya
n = 0
while n < 70:
    x, y = random.randrange(36), random.randrange(36)
    if (x, y) in occ or 4 <= x <= 32 and 4 <= y <= 31: continue
    v = random.random(); add('wtree' if v < .55 else 'cali' if v < .8 else 'kaya', x, y); n += 1
snap = {'v': 1, 'npc': 1, 'size': 36, 'lv': 250, 'style': 'koy', 'fences': fences, 'objs': objs}
p = pathlib.Path(__file__).resolve().parent.parent / 'supabase' / 'steve_snap.json'
p.write_text(json.dumps(snap, ensure_ascii=False, separators=(',', ':')), 'utf-8')
print(len(objs), 'nesne,', len(fences), 'çit,', p.stat().st_size, 'bayt')
