#!/usr/bin/env python3
"""Renk çeşidi üretici: işlenmiş img/<kaynak>.png içindeki tek bir renk bölgesinin tonunu değiştirir.

Kullanım:  python3 araclar/renk.py <kaynak> <kaynak_ton_alt> <kaynak_ton_ust> <ad>:<hedef_ton>[:<doygunluk>:<parlaklik>] ...
Örnek:     python3 araclar/renk.py posta 345 15 posta_mavi:215 posta_yesil:120:.8:.9
- Tonlar derece (0-360). Alt > üst ise aralık 0'ı sarar (kırmızı: 345 15).
- Yalnızca o tondaki doygun pikseller değişir; ahşap, saman, yazı vb. aynı kalır.
- Arka planı zaten silinmiş img/ dosyasından çalıştığı için mor renk de güvenle üretilir.
- img/<ad>.png yazılır, resimler.json'a kaynağın ayarları (k, dx, dy, oz) kopyalanır.
"""
import json, sys
import numpy as np
from PIL import Image

KOK = __file__.rsplit('/araclar/', 1)[0]


def hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx = a.max(-1); mn = a.min(-1); d = mx - mn + 1e-6
    h = np.where(mx == r, ((g - b) / d) % 6, np.where(mx == g, (b - r) / d + 2, (r - g) / d + 4)) * 60
    return h, d / (mx + 1e-6), mx


def rgb(h, s, v):
    c = v * s; x = c * (1 - np.abs((h / 60) % 2 - 1)); m = v - c; z = 0 * c
    i = (h // 60).astype(int) % 6
    R = np.choose(i, [c, x, z, z, x, c]); G = np.choose(i, [x, c, c, x, z, z]); B = np.choose(i, [z, z, x, c, c, x])
    return np.stack([R + m, G + m, B + m], -1)


def main():
    src, lo, hi = sys.argv[1], float(sys.argv[2]), float(sys.argv[3])
    im = Image.open(f'{KOK}/img/{src}.png').convert('RGBA')
    a = np.asarray(im).astype(np.float32) / 255
    h, s, v = hsv(a[..., :3])
    ton = ((h >= lo) | (h <= hi)) if lo > hi else ((h >= lo) & (h <= hi))
    mask = ton & (s > .3) & (v > .12) & (a[..., 3] > 0)
    mid = ((lo + (hi + 360 if lo > hi else hi)) / 2) % 360
    rel = (h - mid + 180) % 360 - 180          # bölge içindeki ton farkı korunur (gölge/ışık)
    meta = json.load(open(f'{KOK}/img/resimler.json'))
    for arg in sys.argv[4:]:
        p = arg.split(':'); ad, hedef = p[0], float(p[1])
        ks = float(p[2]) if len(p) > 2 else 1; kv = float(p[3]) if len(p) > 3 else 1
        out = a.copy()
        new = rgb((hedef + rel * .6) % 360, np.clip(s * ks, 0, 1), np.clip(v * kv, 0, 1))
        out[..., :3][mask] = new[mask]
        Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8), 'RGBA').save(f'{KOK}/img/{ad}.png')
        meta[ad] = {k: x for k, x in (meta.get(src) or {}).items() if k in ('k', 'dx', 'dy', 'oz')}
        print('yazıldı:', ad, int(mask.sum()), 'piksel')
    json.dump(meta, open(f'{KOK}/img/resimler.json', 'w'), ensure_ascii=False, indent=1)


if __name__ == '__main__':
    main()
