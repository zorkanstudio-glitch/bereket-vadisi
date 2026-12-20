#!/usr/bin/env python3
"""Görsel üretme aracından gelen ham resimleri oyuna hazırlar.

Kullanım:  python3 araclar/gorsel.py            (gorsel/ham içindeki her şey)
           python3 araclar/gorsel.py ev ambar   (yalnızca bu adlar)

- gorsel/ham/<ad>.png|jpg|jpeg|webp okunur. <ad>, docs/GORSEL.md listesindeki addır (ev, ev.koy, ikon_elma ...).
- Arka plan silinir: resmin kenarlarındaki renk (düz magenta önerilir) kenardan başlayarak şeffaf yapılır,
  kenarlardaki renk taşması temizlenir. Resim zaten şeffafsa dokunulmaz.
- Boş kenarlar kırpılır, boyut küçültülür (ikonlar en çok 128 px, diğerleri en çok 512 px genişlik).
- img/<ad>.png yazılır, img/resimler.json güncellenir (önceden elle girilen k, dx, dy korunur).
- img/kontrol.png: işlenen resimlerin damalı zemin üstünde toplu görünümü.
- --aci: yapının duvar alt kenarlarını oyunun 2:1 izometrik açısına (26,6°) getirir. Görsel araçları bu açıyı
  çoğu zaman tutturamıyor (duvarlar daha yatık çıkıyor). Alt kenarların eğimi ölçülür, resim yatayda daraltılır;
  L biçimli yapılarda da çalışır, dikey çizgiler dikey kalır.
- --duz: önden çizilmiş düz nesneyi (pano) oyunun çapraz eksenine yatırır.
- --bosluk: kapalı boşlukları siler; mor hareyi yalnızca dış kenardaki ince şeritte temizler (mor nesneler: erik, üzüm...).
- --cerceve: çıkartma tarzında gelen resmin dış beyaz kenarını siler (dışarıdan başlayıp açık renkli, solgun
  piksellerden ilerler; nesnenin koyu dış çizgisinde durur, içteki beyazlar kalır).
- --delik: çit tahtaları arası gibi nesnenin içinde kapalı kalan arka plan boşluklarını da siler (ağıllar, kümesler).
  Bunlar bir kez verilince resimler.json'a yazılır, sonraki işlemlerde kendiliğinden uygulanır.
Gerekenler: Pillow, numpy.
"""
import json, sys
from pathlib import Path
import numpy as np
from PIL import Image

KOK = Path(__file__).resolve().parent.parent
HAM, CIKTI = KOK / 'gorsel' / 'ham', KOK / 'img'
UZ = ('.png', '.jpg', '.jpeg', '.webp')
# varsayılan genişlik katı: resim, nesnenin kapladığı karelerin genişliğine göre çizilir
VARS_K = {'korkuluk': .55, 'kuyu': .75, 'wtree': .8, 'kaya': .7, 'cali': .7, 'cicek': .9, 'inek': .8, 'kus_evi': 0.6, 'odun': 0.6, 'bank': 0.6, 'fici': 0.55, 'posta': 0.55, 'kus_banyosu': 0.55, 'ruzgar_gulu': 0.7, 'cardak': 0.95, 'el_arabasi': 0.65, 'kovan': 0.7, 'keci': 0.85, 'balon': 0.95, 'su_pompasi': 0.7, 'tabela': 0.7, 'guvercinlik': 0.75, 'bisiklet': 0.75, 'gul_kemeri': 0.85, 'bal_kabagi': 0.65, 'kamp_atesi': 0.75, 'salincak': 0.8, 'ordek': 0.9, 'alpaka': 0.95, 'hamak': 0.85, 'tas_kopru': 0.85, 'traktor': 0.85, 'gunes_saati': 0.7, 'cicek_kulesi': 0.75, 'tas_firin': 0.85, 'mini_sera': 0.85, 'su_carki': 0.85, 'kopek_kulubesi': 0.8, 'saat_kulesi': 0.95}


def arka_sil(im, delik=False):
    a = np.asarray(im.convert('RGBA')).astype(np.float32)
    rgb, al = a[..., :3], a[..., 3]
    kenar = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    if np.median(kenar[:, 3]) < 20:          # zaten şeffaf
        return im.convert('RGBA')
    key = np.median(kenar[:, :3], axis=0)
    d = np.sqrt(((rgb - key) ** 2).sum(-1))
    t1, t2 = 40.0, 120.0
    gevsek = d < t2
    # kenardan bağlantılı bölge (yalnızca arka plan; nesnenin içindeki benzer renkler kalır)
    bag = np.zeros_like(gevsek)
    bag[0], bag[-1], bag[:, 0], bag[:, -1] = gevsek[0], gevsek[-1], gevsek[:, 0], gevsek[:, -1]
    if delik:  # kapalı boşluklar (delik=True ya da 'bosluk') (çit tahtaları arası): arka plan rengine çok yakın her nokta da başlangıç olur
        bag |= d < 25
    while True:
        y = bag.copy()
        y[1:] |= bag[:-1]; y[:-1] |= bag[1:]; y[:, 1:] |= bag[:, :-1]; y[:, :-1] |= bag[:, 1:]
        y &= gevsek
        if (y == bag).all():
            break
        bag = y
    alfa = np.where(bag, np.clip((d - t1) / (t2 - t1), 0, 1), 1.0)
    # renk taşmasını temizle: yarı şeffaf kenarlardan arka plan rengini çıkar
    m = (alfa > 0) & (alfa < 1)
    aa = np.maximum(alfa[..., None], 1e-3)
    rgb = np.where(m[..., None], np.clip((rgb - (1 - aa) * key) / aa, 0, 255), rgb)
    if delik and delik != 'oz':  # 'oz': mor/pembe nesne, yalnızca kapalı boşluklar silinir, renk düzeltmesi yok
    # kenarlarda kalan mor hareyi griye çek, çok morsa şeffaflaştır
        fazla = np.clip(np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1], 0, None)
        if delik == 'bosluk':  # mor nesne: yalnızca dış kenara yakın ince şeritte (içteki mor meyveler kalır)
            bant = alfa < 0.5
            for _ in range(max(4, im.width // 150)):
                b2 = bant.copy()
                b2[1:] |= bant[:-1]; b2[:-1] |= bant[1:]; b2[:, 1:] |= bant[:, :-1]; b2[:, :-1] |= bant[:, 1:]
                bant = b2
            fazla = np.where(bant, fazla, 0)
        rgb = rgb - np.stack([fazla, np.zeros_like(fazla), fazla], -1)
        alfa = alfa * (1 - np.clip((fazla - 40) / 60, 0, 1))
    out = np.dstack([rgb, al * alfa]).astype(np.uint8)
    return Image.fromarray(out, 'RGBA')


def alt_profil(im):
    al = np.asarray(im)[..., 3] > 128
    alt = np.full(al.shape[1], -1)
    for x in range(al.shape[1]):
        ys = np.nonzero(al[:, x])[0]
        if len(ys): alt[x] = ys[-1]
    return alt


def aci_duzelt(im):
    """Duvar alt kenarlarının eğimini ölçer (her yönde, L biçimli yapılarda da), resmi yatayda daraltıp
    eğimi 0,5'e (2:1 izometrik) getirir."""
    alt = alt_profil(im)
    W, r = len(alt), 20
    es = []
    for x in range(r, W - r):
        p = alt[x - r:x + r + 1]
        if (p < 0).any() or np.abs(np.diff(p)).max() > 6: continue
        e = abs(p[-1] - p[0]) / (2 * r)
        if .15 < e < .9: es.append(e)
    if len(es) < 20: return im, None
    m = float(np.median(es))
    yeni = max(1, round(im.width * m / .5))
    return im.resize((yeni, im.height), Image.LANCZOS), round(m, 3)


def duz_yatir(im):
    """Önden çizilmiş düz nesneyi (pano gibi) oyunun x eksenine yatırır: sağa gidildikçe aşağı (eğim 0,5)."""
    a = np.asarray(im).astype(np.float32)
    H, W = a.shape[:2]
    ek = int(W * .5) + 2
    out = np.zeros((H + ek, W, 4), np.float32)
    for x in range(W):
        y0 = x * .5; i0 = int(y0); f = y0 - i0
        for i, w in ((i0, 1 - f), (i0 + 1, f)):
            out[i:i + H, x] += a[:, x] * w
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), 'RGBA')


def cerceve_sil(im):
    import numpy as np
    a = np.asarray(im.convert('RGBA')).astype(np.int16)
    rgb, al = a[..., :3], a[..., 3]
    mn, mx = rgb.min(-1), rgb.max(-1)
    acik = (mn > 170) & (mx - mn < 60) | (al < 250)      # beyaz kenar ve yarı saydam kenar pikselleri
    sil = al < 10                                         # dışarısı
    for _ in range(400):                                  # dışarıdan içe, açık piksellerden yayıl
        b = sil.copy()
        b[1:] |= sil[:-1]; b[:-1] |= sil[1:]; b[:, 1:] |= sil[:, :-1]; b[:, :-1] |= sil[:, 1:]
        b &= acik | sil
        if (b == sil).all():
            break
        sil = b
    # kenarda kalan açık hare: silinene komşu, açık ve solgun pikselleri yarı saydam yap
    k = sil.copy(); k[1:] |= sil[:-1]; k[:-1] |= sil[1:]; k[:, 1:] |= sil[:, :-1]; k[:, :-1] |= sil[:, 1:]
    hare = k & ~sil & (mn > 130) & (mx - mn < 80)
    out = a.copy(); out[..., 3][sil] = 0; out[..., 3][hare] = (out[..., 3][hare] * .35).astype(np.int16)
    return Image.fromarray(out.astype(np.uint8), 'RGBA')


def kirp_kutu(im):
    """Kırpma kutusu: belirgin piksellere göre (soluk hale ve dağınık noktalar kutuyu büyütmesin), 2 px pay ile."""
    a = np.asarray(im.getchannel('A'))
    ys, xs = np.nonzero(a > 100)
    if not len(xs):
        return None
    return (max(xs.min() - 2, 0), max(ys.min() - 2, 0), min(xs.max() + 3, a.shape[1]), min(ys.max() + 3, a.shape[0]))


def tek_parca(im):
    """Yalnızca en büyük bağlı parçayı tutar (kopuk süs parçaları, uçan arılar silinir)."""
    a = np.array(im.convert('RGBA'))
    m = a[..., 3] > 24
    lab = np.zeros(m.shape, np.int32); n = 0; boy = {}
    for y0, x0 in zip(*np.nonzero(m)):
        if lab[y0, x0]: continue
        n += 1; yig = [(y0, x0)]; lab[y0, x0] = n; c = 0
        while yig:
            y, x = yig.pop(); c += 1
            for yy, xx in ((y+1, x), (y-1, x), (y, x+1), (y, x-1)):
                if 0 <= yy < m.shape[0] and 0 <= xx < m.shape[1] and m[yy, xx] and not lab[yy, xx]:
                    lab[yy, xx] = n; yig.append((yy, xx))
        boy[n] = c
    if n > 1:
        en = max(boy, key=boy.get)
        a[..., 3] = np.where((lab == en) | ~m, a[..., 3], 0)
    return Image.fromarray(a, 'RGBA')


def isle(ad, yol, aci=False, duz=False, delik=False, tek=False, cerceve=False):
    im = arka_sil(Image.open(yol), delik)
    if cerceve:
        im = cerceve_sil(im); print('  çıkartma beyaz kenarı silindi')
    if tek:
        im = tek_parca(im); print('  yalnızca ana parça tutuldu')
    if duz:
        kutu = im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox()
        im = duz_yatir(im.crop(kutu)); print('  düz nesne x eksenine yatırıldı')
    elif aci:
        im, e = aci_duzelt(im)
        print('  açı düzeltildi, ölçülen eğim:', e, '-> 0.5')
    kutu = kirp_kutu(im)
    if not kutu:
        print('  boş resim, atlandı:', ad); return None
    im = im.crop(kutu)
    enc = 128 if ad.startswith('ikon_') else 512
    oran = enc / (max(im.size) if ad.startswith('ikon_') else im.width)
    if oran < 1:
        im = im.resize((max(1, round(im.width * oran)), max(1, round(im.height * oran))), Image.LANCZOS)
    im.save(CIKTI / (ad + '.png'), optimize=True)
    return im


def kontrol(adlar):
    ims = [(a, Image.open(CIKTI / (a + '.png'))) for a in adlar if (CIKTI / (a + '.png')).exists()]
    if not ims:
        return
    hc, n = 200, 6
    sat = (len(ims) + n - 1) // n
    zem = Image.new('RGBA', (hc * n, hc * sat), (255, 255, 255, 255))
    for y in range(0, zem.height, 16):
        for x in range(0, zem.width, 16):
            if (x // 16 + y // 16) % 2:
                zem.paste((225, 225, 225, 255), (x, y, x + 16, y + 16))
    for i, (a, im) in enumerate(ims):
        o = min(180 / im.width, 180 / im.height)
        k = im.resize((max(1, int(im.width * o)), max(1, int(im.height * o))), Image.LANCZOS)
        x, y = (i % n) * hc + (hc - k.width) // 2, (i // n) * hc + (hc - k.height) // 2
        zem.alpha_composite(k, (x, y))
    zem.convert('RGB').save(CIKTI / 'kontrol.png')


def main():
    CIKTI.mkdir(exist_ok=True)
    js = CIKTI / 'resimler.json'
    man = json.loads(js.read_text('utf-8')) if js.exists() else {}
    hamlar = {p.stem: p for p in sorted(HAM.glob('*')) if p.suffix.lower() in UZ}
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]
    aci = '--aci' in sys.argv
    adlar = arg or list(hamlar)
    for ad in adlar:
        if ad not in hamlar:
            print('bulunamadı:', ad); continue
        print('işleniyor:', ad)
        e = man.get(ad, {})
        if aci: e['aci'] = 1
        if '--duz' in sys.argv: e['duz'] = 1
        if '--delik' in sys.argv: e['delik'] = 1
        if '--bosluk' in sys.argv: e['bosluk'] = 1
        if '--oz' in sys.argv: e['oz'] = 1
        if '--tek' in sys.argv: e['tek'] = 1
        if '--cerceve' in sys.argv: e['cerceve'] = 1
        if isle(ad, hamlar[ad], bool(e.get('aci')), bool(e.get('duz')), True if e.get('delik') else ('bosluk' if e.get('bosluk') else ('oz' if e.get('oz') else False)), bool(e.get('tek')), bool(e.get('cerceve'))) is not None:
            if 'k' not in e and ad in VARS_K:
                e['k'] = VARS_K[ad]
            man[ad] = e
    js.write_text(json.dumps(dict(sorted(man.items())), ensure_ascii=False, indent=1), 'utf-8')
    kontrol(sorted(man))
    print(len(man), 'resim kayıtlı:', js)


if __name__ == '__main__':
    main()
