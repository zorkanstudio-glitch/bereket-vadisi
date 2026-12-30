# Bereket Vadisi: Görsel üretim rehberi

Oyundaki bütün çizimler şu an kodla yapılıyor. Bu rehberdeki resimleri bir görsel üretme aracıyla üretip
oyuna koyunca, her resim kendi adındaki kod çiziminin yerine geçer. Resmi olmayan her şey kodla çizilmeye
devam eder, yani resimleri **parça parça** ekleyebilirsin: önce ev ve ambar, sonra diğerleri.

## İş akışı

1. **Önce stil örneğini üret:** İlk resim çiftlik evi (`ev`) olsun. Beğendiğin sonucu bulana kadar dene.
2. **Stili sabitle:** Beğendiğin ev resmini, aracın "referans görsel" ya da "stil referansı" özelliğiyle
   sonraki her resme ver. Bütün resimlerin aynı elden çıkmış gibi görünmesinin en önemli kuralı bu.
3. Her resim için aşağıdaki **ortak stil metnini** ve o resmin **kendi metnini** birlikte yaz.
4. Resmi, listedeki **adıyla** kaydet: `ev.png`, `ev.koy.png`, `ikon_elma.png` ...
   (jpg ve webp de olur.)
5. Resimleri GitHub'daki depoda `gorsel/ham/` klasörüne yükle (github.com'da klasörü açıp
   "Add file › Upload files"). İstersen bana sohbetten de gönderebilirsin.
6. Ben `python3 araclar/gorsel.py` ile resimleri hazırlarım: arka planı silerim, kırparım, küçültürüm,
   `img/` klasörüne koyarım. Oyunda yerine oturduğunu kontrol eder, gerekirse boyut ve konum ayarı yaparım.

## Ortak stil metni (her resme ekle)

Görsel üretme araçları İngilizce metinle daha tutarlı sonuç veriyor:

```
Isometric game asset for a cozy mobile farming game. True 2:1 isometric projection
(dimetric, 26.57° slope), seen from the front corner: the object's left wall faces
bottom-left, its right wall faces bottom-right. Soft hand-painted cartoon style, gentle
cel shading, warm saturated colors, clean dark-brown outlines, light from the upper left
(left walls lit, right walls in light shade). One single object, fully visible, centered,
no ground tile, no grass, no shadow, no text, no frame.
Plain solid flat magenta background (#FF00FF).
```

**Neden magenta arka plan:** Resim işleme aracı arka planı otomatik siler. Magenta, oyundaki hiçbir
nesnede olmayan bir renk. Araç şeffaf arka planlı PNG verebiliyorsa o daha da iyi.

**Açı:** Görsel araçları oyunun tam izometrik açısını (26,6°) genellikle tutturamıyor, duvarlar biraz daha yatık çıkıyor. Bunu dert etme: hazırlama aracı yapıların açısını kendisi düzeltiyor (`--aci`). Önemli olan iki duvarın da görünmesi ve kapının solda olması.

**Dikkat:**
- Resimde **yazı, logo, imza ya da filigran** olmasın.
- Bilinen bir oyunun karakterlerine, binalarına ya da tarzına benzetme isteme ("… gibi" deme). Tarz bizim olsun.
- Kare biçiminde (1024×1024) üret. Nesne kenarlara değmesin, çevresinde boşluk kalsın.
- **Bina kapıları sol duvarda** olsun (oyunda kapılar sol duvara çiziliyor).

## Öncelik sırası

1. Ev, ambar, sipariş panosu (her oyuncu ilk ekranda görür)
2. Ürün ikonları (pazar, ambar, siparişler: her yerde görünür)
3. Ekinler
4. Üretim binaları (varsayılan tarz)
5. Meyve ağaçları
6. Köy ve modern tarz binaları
7. Süsler, doğa, kervan
8. Otomasyon (traktör, köylü işçi)

## 1. Yapılar

"Kare" sütunu, nesnenin çiftlikte kapladığı alan. Metinde bu ölçüyü yazmak, aracın oranları doğru
kurmasına yardım eder.

Üç tarz var: **varsayılan** (10. seviyeden önce ve seçim yapmayanlar), **köy** (Köy Birliği) ve
**modern** (Vadi Tarım A.Ş.). Köy ya da modern resmi yoksa varsayılan resim kullanılır.

| Ad | Kare | Metin |
|---|---|---|
| `ev` | 3×3 | a cozy farmhouse on a 3x3 tile footprint: cream plaster walls, red gable roof, white-framed windows, wooden front door on the left wall, small brick chimney |
| `ev.koy` | 3×3 | a rustic village farmhouse on a 3x3 tile footprint: grey stone foundation, half-timbered cream walls with dark wooden beams, terracotta tile roof, flower boxes under the windows, stone chimney |
| `ev.modern` | 3×3 | a modern farmhouse on a 3x3 tile footprint: white panel walls, large glass windows with dark frames, flat dark grey roof covered with solar panels, dark grey door on the left wall |
| `ambar` | 2×2 | a red wooden barn on a 2x2 tile footprint: white X-braced double door on the left wall, dark grey gable roof, a small wheat sign on the right gable |
| `ambar.koy` | 2×2 | a rustic plank barn on a 2x2 tile footprint: brown wooden planks, low stone foundation, golden thatched straw roof, X-braced wooden door on the left wall |
| `ambar.modern` | 2×2 | a modern storage shed on a 2x2 tile footprint: silver corrugated metal walls, grey roll-up garage door on the left wall, low-pitched dark blue-grey metal roof |
| `pano` | 2×1 | a wooden order notice board on two posts, 2x1 tiles wide, three paper notes pinned on it, board facing bottom-left |
| `yem` | 2×2 | a small feed mill on a 2x2 tile footprint: wooden walls, green gable roof, a four-blade wooden windmill on the right gable |
| `yem.koy` | 2×2 | a rustic stone feed mill on a 2x2 tile footprint: grey-beige stone walls with timber beams, thatched straw roof, a wooden windmill with cloth sails on the right gable |
| `yem.modern` | 2×2 | a modern feed factory on a 2x2 tile footprint: light grey metal walls, flat roof, a slim white three-blade wind turbine standing on the roof |
| `firin` | 2×2 | a country bakery on a 2x2 tile footprint: warm brick walls, dark brown roof, dark arched oven door on the left wall, tall brick chimney |
| `firin.koy` | 2×2 | a rustic stone bakery on a 2x2 tile footprint: red brick walls on a stone base, dark terracotta roof, arched oven door, stone chimney |
| `firin.modern` | 2×2 | a modern bakery on a 2x2 tile footprint: light grey panel walls, flat roof, a steel chimney pipe, wide glass window on the right wall |
| `mandira` | 2×2 | a small dairy on a 2x2 tile footprint: clean white walls with a blue tint, blue roof, blue door on the left wall, one window on the right wall |
| `mandira.koy` | 2×2 | a rustic dairy on a 2x2 tile footprint: whitewashed walls with timber beams, stone foundation, terracotta roof, blue wooden door, window with a flower box |
| `mandira.modern` | 2×2 | a modern dairy on a 2x2 tile footprint: white panel walls, wide glass window, flat blue roof with solar panels, blue door |
| `dokuma` | 2×2 | a weaving workshop on a 2x2 tile footprint: soft lilac walls, purple roof, purple door on the left wall, one window on the right wall |
| `dokuma.koy` | 2×2 | a rustic weaving workshop on a 2x2 tile footprint: beige timber-framed walls, stone foundation, dark slate roof, purple wooden door, window with a flower box |
| `dokuma.modern` | 2×2 | a modern textile workshop on a 2x2 tile footprint: pale lilac panel walls, wide glass window, flat purple roof, purple door |
| `kumes` | 3×3 | a chicken yard on a 3x3 tile footprint: sandy ground inside a low wooden fence, a small yellow wooden hen house with red roof in the back corner, NO animals |
| `kumes.koy` | 3×3 | a rustic chicken yard on a 3x3 tile footprint: sandy ground, low wooden fence, a small plank hen house with thatched roof in the back corner, NO animals |
| `kumes.modern` | 3×3 | a modern chicken yard on a 3x3 tile footprint: sandy ground, low metal fence, a small grey metal hen house with dark roof in the back corner, NO animals |
| `ahir` | 3×3 | a cow pen on a 3x3 tile footprint: grass ground inside a low wooden fence, a small red barn shed with dark roof in the back corner, NO animals |
| `ahir.koy` | 3×3 | a rustic cow pen on a 3x3 tile footprint: grass ground, low wooden fence, a small brown plank shed with terracotta roof in the back corner, NO animals |
| `ahir.modern` | 3×3 | a modern cow pen on a 3x3 tile footprint: grass ground, low metal fence, a small silver metal shed with red roof in the back corner, NO animals |
| `agil` | 3×3 | a sheep pen on a 3x3 tile footprint: grass ground inside a low wooden fence, a small beige shed with brown roof in the back corner, NO animals |
| `agil.koy` | 3×3 | a rustic sheep pen on a 3x3 tile footprint: grass ground, low wooden fence, a small stone-and-plank shed with thatched roof in the back corner, NO animals |
| `agil.modern` | 3×3 | a modern sheep pen on a 3x3 tile footprint: grass ground, low metal fence, a small light grey metal shed with dark roof in the back corner, NO animals |

Kümes, ahır ve ağıldaki **hayvanları oyun kendisi çizip yürütüyor**, o yüzden resimde hayvan olmasın.

## 2. Ürün ikonları

İkonlarda izometrik açı gerekmez. Ortak stil metninin yerine şunu kullan:

```
Game item icon for a cozy mobile farming game. Soft hand-painted cartoon style, gentle
cel shading, warm saturated colors, clean dark-brown outline, light from the upper left.
One single item, centered, slightly from above, no text, no frame, no shadow.
Plain solid flat magenta background (#FF00FF).
```

| Ad | Metin |
|---|---|
| `ikon_bugday` | a bundle of golden wheat ears |
| `ikon_cilek` | two red strawberries with green leaves |
| `ikon_ahududu` | a small cluster of raspberries |
| `ikon_yabanmersini` | a handful of blueberries |
| `ikon_bogurtlen` | a few blackberries with a leaf |
| `ikon_soya` | a green soybean pod |
| `ikon_havuc` | an orange carrot with green top |
| `ikon_aycicegi` | a sunflower head |
| `ikon_elma` | a shiny red apple |
| `ikon_armut` | a yellow-green pear |
| `ikon_kiraz` | a pair of red cherries |
| `ikon_seftali` | a peach |
| `ikon_erik` | a purple plum |
| `ikon_portakal` | an orange with a leaf |
| `ikon_nar` | a pomegranate |
| `ikon_zeytin` | a sprig of green olives |
| `ikon_tavukyemi` | a small sack of chicken feed with grains |
| `ikon_inekyemi` | a small sack of cow feed, green label |
| `ikon_koyunyemi` | a small sack of sheep feed, orange label |
| `ikon_yumurta` | a brown egg |
| `ikon_sut` | a glass milk bottle |
| `ikon_yun` | a ball of white wool |
| `ikon_ekmek` | a loaf of bread |
| `ikon_misirekmegi` | a round sweet bun |
| `ikon_kek` | a slice of strawberry cake |
| `ikon_tereyagi` | a block of butter on a small plate |
| `ikon_peynir` | a wedge of cheese |
| `ikon_atki` | a knitted red scarf |
| `ikon_kazak` | a knitted sweater |
| `ikon_coin` | a single gold coin |
| `ikon_xp` | a glowing blue star |
| `ikon_box` | a closed wooden crate |

## 3. Ekinler

Toprak oyunda ayrıca çiziliyor; resimde **yalnızca bitkiler** olsun, toprak ya da çimen olmasın.
Ortak stil metnine şunu ekle: `a small patch of four plants arranged in a diamond, no soil`.

| Ad | Metin |
|---|---|
| `filiz` | tiny green seedlings just sprouting (bütün ekinlerin ilk aşaması) |
| `<ekin>_2` | half-grown plants, green, not ripe yet |
| `<ekin>_3` | fully grown, ripe and ready to harvest |
| `curuk` | wilted, dried brown dead plants (çürümüş ekin, hepsi için ortak) |

`<ekin>` yerine şu adları yaz: `bugday` (wheat), `cilek` (strawberry plants with red berries), `ahududu`
(raspberry bushes), `yabanmersini` (blueberry bushes), `bogurtlen` (blackberry bushes), `soya`
(soybean plants), `havuc` (carrot tops with orange roots peeking out), `aycicegi` (sunflowers).
Örnek: `bugday_2`, `bugday_3`, `cilek_2`, `cilek_3` …

İstersen her ekinin kendi filizini de üretebilirsin (`bugday_1` …); varsa ortak `filiz` yerine o kullanılır.

## 4. Meyve ağaçları

Her ağaç için iki resim: meyvesiz (büyürken) ve meyve dolu (toplamaya hazır). 1×1 kare.

| Ad | Metin |
|---|---|
| `ag_elma` / `ag_elma_olgun` | a young apple tree with a round green canopy, no fruit / the same tree full of ripe red apples |
| `ag_armut` / `ag_armut_olgun` | a pear tree, no fruit / full of yellow-green pears |
| `ag_kiraz` / `ag_kiraz_olgun` | a cherry tree, no fruit / full of red cherries |
| `ag_seftali` / `ag_seftali_olgun` | a peach tree, no fruit / full of peaches |
| `ag_erik` / `ag_erik_olgun` | a plum tree, no fruit / full of purple plums |
| `ag_portakal` / `ag_portakal_olgun` | an orange tree with dark glossy leaves, no fruit / full of oranges |
| `ag_nar` / `ag_nar_olgun` | a pomegranate tree, no fruit / full of red pomegranates |
| `ag_zeytin` / `ag_zeytin_olgun` | an olive tree with silvery-green leaves, no fruit / full of olives |

İpucu: önce meyvesiz ağacı üret, sonra onu referans verip "the same tree, now full of …" diye iste.

## 5. Süsler, doğa, kervan

| Ad | Kare | Metin |
|---|---|---|
| `cicek` | 1×1 | a small flower bed with dark soil and colorful flowers |
| `korkuluk` | 1×1 | a friendly scarecrow with a straw hat and blue shirt on a wooden pole |
| `kuyu` | 1×1 | a round stone water well with a small red wooden roof |
| `havuz` | 2×2 | a small pond with a stone rim, lily pads and a pink flower |
| `wtree` | 1×1 | a tall dark green pine tree |
| `kaya` | 1×1 | a grey boulder |
| `cali` | 1×1 | a round green bush with a few red berries |
| `kervan` | yaklaşık 2×1 | a covered wooden wagon with a cream canvas top and a small red flag, two wooden crates beside it, pulled by an ox, facing bottom-left |

| `piknik` | 1×1 | a cozy picnic spot: a red-and-white checkered blanket spread flat on the ground in a diamond shape, a wicker picnic basket with an open lid, a loaf of bread, a few red apples and a glass jug of lemonade on the blanket |
| `cesme` | 1×1 | a small decorative garden fountain: round light grey stone basin, a two-tier stone column in the middle with clear blue water flowing down, a few water drops, a tiny bit of moss on the stone |
| `fener` | 1×1 | a tall black wrought-iron garden lantern post with an ornate curled top, a glass lantern glowing warm yellow, a small stone base |

**Çit:** Çit karelerin kenarına dizilir. Tek bir parça çizilir, oyun öbür yön için aynalar.

| Ad | Metin |
|---|---|
| `cit` | a single short section of rustic wooden farm fence exactly one tile edge long, running diagonally from upper-left to lower-right: two round wooden posts at the ends and one in the middle, two horizontal weathered wooden rails, warm brown wood |
| `cit.modern` | a single short section of modern farm fence exactly one tile edge long, running diagonally from upper-left to lower-right: three slim galvanized steel posts, two horizontal silver metal rails, clean and new |

**Saman balyaları:** Bir kareye 4 tane sığar, küçük görünür. Rengin baskın olması önemli.

| Ad | Metin |
|---|---|
| `balya_sari` | a single rectangular golden straw hay bale tied with two brown twine bands, loose straw ends sticking out |
| `balya_kirmizi` | a single round hay bale wrapped in glossy red plastic film, straw visible on the flat round side |
| `balya_mavi` | a single round hay bale wrapped in glossy blue plastic film, straw visible on the flat round side |
| `balya_yesil` | a single round hay bale wrapped in glossy green plastic film, straw visible on the flat round side |
| `balya_mor` | a single round hay bale wrapped in glossy purple plastic film, straw visible on the flat round side |

Tarla toprağı kodla çiziliyor.

## 6. Otomasyon (seviye 15)

Modern yolda traktör, Köy yolunda köylü işçi. İşlevleri aynı: 2×2 tarlayı tek işte hasat eder ya da eker.
Çiftlikte durdukları yerin resmi ve iş sırasında tarlada gezen hâlleri:

| Ad | Kare | Metin |
|---|---|---|
| `isci.modern` | 1×2 | a modern farm tractor parked on a 1x2 tile footprint, its length running along the right side so the long side faces bottom-right and the front points bottom-left: glossy green body, large black rear tires with yellow rims, smaller front tires, enclosed cab with clear blue-tinted glass, short black exhaust pipe, round headlights, small rear hitch, clean and new, no driver, no text or logo |
| `isci.koy` | 2×1 | a small rustic farmhand's hut on a 2x1 tile footprint, the long wall facing bottom-left: low grey stone foundation, half-timbered cream walls with dark wooden beams, golden thatched straw roof, a wooden plank door on the long left wall, a small window on the short right wall, a wooden hoe and a pitchfork leaning on the wall beside the door, a small hay bundle on the ground next to it |
| `is_koylu` | - | a small farmhand character, full body, walking toward bottom-left in three-quarter isometric view, holding a wooden hoe over the shoulder: wide straw hat, cream linen shirt with rolled sleeves, brown vest, brown trousers, sturdy boots, friendly round face, slightly chunky proportions; one single character, no ground, no shadow |

Traktör tarlada gezerken `isci.modern` resmi küçültülüp kullanılır, ayrıca hareket resmi gerekmez.
`is_koylu` için ortak stil metnindeki "isometric game asset ... walls" kısmı yerine
`Game character sprite for a cozy mobile farming game, three-quarter isometric view` yaz; geri kalanı aynı.

## 7. Koleksiyon çıkartmaları

Koleksiyon albümündeki her çıkartma bir etkinlik nesnesidir (süs, hayvan, ağaç). Çıkartma için ayrı resim gerekmez:
oyun nesnenin kendi resmini tırtıklı renkli rozetin üstüne koyar, eksikse koyu siluet gösterir.
Yeni bir koleksiyon için yalnızca etkinlik nesnelerinin resimleri (bölüm 1'deki gibi izometrik) gerekir; genelde 9 nesne.

**Çikolata etkinliği, yeni 5 nesne** (ortak izometrik stil metniyle):

| Ad | Alan | Metin |
|---|---|---|
| `kuzu_cik` | 1×1 | a cute fluffy lamb with chocolate-brown curly wool and a cream face, a small pink bow on one ear, standing on a small round grass base with a few strawberries |
| `cik_kulube` | 2×2 | a small cottage made of chocolate: walls of chocolate bar tiles, roof of wavy chocolate with white icing dripping from the edges, candy windows, a cookie door on the left wall, chocolate chips on the roof |
| `cik_agac` | 1×1 | a small round tree whose leaves are dark green, decorated with hanging chocolates wrapped in shiny gold and red foil, trunk shaped like a twisted chocolate stick |
| `cik_fincan` | 1×1 | a giant red hot chocolate mug used as a garden ornament, filled with chocolate and a big swirl of whipped cream, a marshmallow and a cookie leaning on the rim |
| `cik_fener` | 1×1 | a garden lamp post shaped like a tall striped lollipop stick with a glowing round caramel-colored lantern on top, chocolate base |

## Teknik notlar (geliştirici için)

- Resimler `img/<ad>.png`, ayarlar `img/resimler.json` içinde: `{"ad": {"k": 1, "dx": 0, "dy": 0}}`.
  `k`: genişlik katı (resim, kapladığı karelerin genişliğine göre çizilir), `dx`/`dy`: kaydırma.
- Yapı resmi alttan ortalanır: alt kenarı kapladığı alanın ön köşesine oturur.
- Ağaçta meyve hazırsa `<ad>_olgun`, tarlada `<ekin>_<aşama>` (yoksa ilk aşamada `filiz`), çürükte `curuk` aranır.
- İkonlar `ikon_<ad>`; resmi olanın ikonu her yerde (ambar, pazar, sipariş, balon) değişir.
- Hazırlama aracı: `python3 araclar/gorsel.py [ad …] [--aci]`. Yapılarda `--aci` duvar alt kenarlarını 2:1 açıya getirir (ön köşeden ikiye ayırıp dikey kaydırarak); bir kez verilince `resimler.json` içinde kalır. İşlenen bütün resimler `img/kontrol.png` içinde
  toplu görünür.

## 8. Seviye 41–50 ve birlik ortak binaları

Ortak stil metinleri yukarıdakilerle aynı (yapı, ikon, ekin). Toplam 31 resim.

**Ekinler** (ekin ek metniyle: `a small patch of four plants arranged in a diamond, no soil`)

| Ad | Metin |
|---|---|
| `lavanta_2` / `lavanta_3` | half-grown lavender bushes, green with tiny pale buds / fully grown lavender bushes covered in purple flower spikes |
| `nohut_2` / `nohut_3` | half-grown chickpea plants with small feathery green leaves / fully grown chickpea plants, slightly golden, with plump light-green pods |
| `susam_2` / `susam_3` | half-grown sesame plants, upright green stems / fully grown sesame plants with white bell flowers and green seed capsules along the stems |
| `pirinc_2` / `pirinc_3` | half-grown rice plants, bright green grassy clumps / fully grown rice plants with drooping golden grain heads |

**Ağaçlar** (1×1, yapı stil metniyle)

| Ad | Metin |
|---|---|
| `ag_ayva` / `ag_ayva_olgun` | a quince tree with a round green canopy, no fruit / the same tree full of large yellow quinces |
| `ag_badem` / `ag_badem_olgun` | an almond tree with slender green leaves, no fruit / the same tree full of fuzzy green almond pods |

**Binalar** (2×2, yapı stil metniyle; köy ve modern)

| Ad | Metin |
|---|---|
| `yaghane.koy` | a rustic oil press house on a 2x2 tile footprint: grey stone walls, terracotta roof, a big wooden screw press under a small porch on the right wall, clay oil jars by the door on the left wall |
| `yaghane.modern` | a modern oil mill on a 2x2 tile footprint: light olive-green panel walls, flat roof, two small steel tanks on the right side, glass door on the left wall |
| `sabunhane.koy` | a rustic soap workshop on a 2x2 tile footprint: whitewashed stone walls, dark wooden beams, terracotta roof, stacks of soap bars drying on a wooden shelf by the left wall door, small chimney |
| `sabunhane.modern` | a modern soap workshop on a 2x2 tile footprint: pale lavender panel walls, flat roof, wide glass window on the right wall showing colorful soap bars, white door on the left wall |

**Birlik ortak binaları** (3×3, yapı stil metniyle; tek tarz)

| Ad | Metin |
|---|---|
| `bl_carsi` | a covered village market hall on a 3x3 tile footprint: stone arches on all sides, red tile roof, colorful striped awnings, crates of fruit and vegetables under the arches, no people |
| `bl_han` | a two-storey stone caravan inn on a 3x3 tile footprint: courtyard with a wooden gate on the left wall, small arched windows, wooden balcony on the upper floor, red tile roof, no people |
| `bl_cesme` | a village square with a big ornate stone fountain on a 3x3 tile footprint: paved stone ground, octagonal fountain basin with water, carved stone column with spouts, two small trees in planters at the corners, no people |

**Süs** (1×1, yapı stil metniyle)

| Ad | Metin |
|---|---|
| `zeytin_kupu` | a large decorative terracotta olive oil jar on a small stone base, with a sprig of olive leaves |

**Ürün ikonları** (ikon stil metniyle)

| Ad | Metin |
|---|---|
| `ikon_lavanta` | a small bunch of purple lavender tied with twine |
| `ikon_nohut` | a small pile of beige chickpeas |
| `ikon_susam` | a small wooden spoon of sesame seeds |
| `ikon_pirinc` | a small cloth sack of white rice |
| `ikon_ayva` | a yellow quince with a leaf |
| `ikon_badem` | a few almonds, one cracked open |
| `ikon_zeytinyagi` | a glass bottle of golden-green olive oil with a cork |
| `ikon_aycicekyagi` | a glass bottle of light yellow sunflower oil with a small sunflower on the label |
| `ikon_tahin` | a small glass jar of tahini |
| `ikon_lavantasabunu` | a purple soap bar with a lavender sprig |
| `ikon_zeytinsabunu` | a green olive oil soap bar stamped with an olive leaf |

**Seviye 42–50 süsleri** (ortak stil metniyle; 50. seviyedeki 2×2, ötekiler 1×1)

| Seviye | Ad | Oyundaki adı | Kare | Metin |
|---|---|---|---|---|
| 42 | `lavanta_saksi` | Lavanta saksıları | 1×1 | three terracotta flower pots of different sizes grouped together, each full of blooming purple lavender |
| 43 | `cay_ocagi` | Çay ocağı | 1×1 | a small wooden table with a shiny copper samovar on top, two small tulip-shaped tea glasses on saucers and a little sugar bowl |
| 44 | `degirmen_tasi` | Değirmen taşı | 1×1 | an old round grey millstone with a square hole in the middle, leaning upright against a short wooden post, a few wildflowers at its base |
| 45 | `testi_rafi` | Testi rafı | 1×1 | a rustic wooden shelf with two levels holding several clay water jugs of different shapes, one jug with a painted blue pattern |
| 46 | `sedir` | Kilimli sedir | 1×1 | a low wooden garden bench covered with a red patterned woven rug and two plump cushions |
| 47 | `leylek_yuvasi` | Leylek yuvası | 1×1 | a tall wooden pole with a big round nest of twigs on top and a white stork with black wing tips and a red beak standing in it |
| 48 | `bakir_kazan` | Bakır kazan | 1×1 | a large hammered copper cauldron on a small iron tripod over a few unlit logs, a wooden ladle resting on its rim |
| 49 | `cicek_merdiveni` | Çiçek merdiveni | 1×1 | a small wooden step ladder used as a plant stand, each step holding colorful potted flowers, red, yellow and white |
| 50 | `kasaba_kapisi` | Kasaba kapısı | 2×2 | a grand stone archway gate with two sturdy pillars, a wooden double door left open, small colorful pennant flags strung across the top and climbing ivy on one pillar |
