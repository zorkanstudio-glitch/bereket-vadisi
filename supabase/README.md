# Supabase (Bereket Vadisi)

Proje: `rugvwkwlclsxggqfgtnr` · bölge `eu-west-1` (İrlanda)

## Kurulanlar
| Parça | Ne yapar |
|---|---|
| `migrations/001_schema.sql` | Tablolar ve satır güvenliği (RLS): accounts, saves, players, farms, ratings, player_days, revives, forum_posts |
| `migrations/002_ip_scrub.sql` | Supabase Auth'un oturum ve denetim kayıtlarına yazdığı IP adresi ve tarayıcı bilgisini yazılırken siler. Forum mesajında telefon/e-posta engeli |
| `migrations/003_grants.sql` | İç fonksiyonları dışarıya kapatır |
| `migrations/004_economy_part1.sql` | Ekonomi 1. parça: `act()` işlemleri, `saves_guard`, `game_config`, `trust_log` (ayrıntı: docs/SUNUCU.md) |
| `migrations/005_market.sql` | Pazar yeri: `market_listings` tablosu, `act()` içinde `list` / `buy` / `cancel` / `ack`, süresi dolan ilanı tüccar alır. Ambardan doğrudan satış (`sell`) kaldırıldı |
| `migrations/006_market_merchant_cap.sql` | Tüccar, ilan fiyatından fazlasını ödemez |
| `migrations/007_game_data.sql` | Oyunun bütün verisi veritabanında: `game_config` (`data` oyuna açık, `doc` açıklamalar gizli, giriş yapmadan da okunur), `seed_catalog` (57 tohumluk havuz, dışarı kapalı). Statik sunucuda veri dosyası kalmadı |
| `migrations/008_economy_part2_3.sql` | Ekonomi 2-3. parça: market alımı, taşıma, silme, çit, arazi, ambar, temizleme, bina üretimi ve toplama sunucuda; yeni çiftlik sunucuda kurulur |
| `migrations/009_economy_part4_6.sql` | Ekonomi 4-6. parça: siparişler ve canlandırma ödülü sunucuda; güvenilen işlemler ve `report_prod` kapandı |
| `migrations/010_mini_objects.sql` | Küçük nesneler (saman balyası): bir karede 4 tane, her biri bir çeyrekte; çeyreği sunucu seçer |
| `migrations/011_rotate.sql` | Döndürme: nesnede `r = 1` ise eni ile boyu yer değiştirir; `act()` içinde `rot` işlemi, taşıma döndürülmüş boyutla denetlenir |
| `migrations/012_orders9.sql` | Sipariş panosu 9 yer; teslim edilen ya da değiştirilen siparişin yeri ödülü kadar bekler (`economy.orderWaitCoin` sn/altın, `economy.orderWaitXp` sn/XP). Balya açıklaması |
| `migrations/013_reports_blocks.sql` | Google Play kullanıcı içeriği kuralları: `reports` (şikâyet, günde 30, 3 farklı şikâyette mesaj gizlenir), `blocks` (engelleme; engellenenin mesajları sunucudan hiç gelmez), `forum_posts.hidden`. Hesap silme `functions/hesap` içindeki `sil` işlemidir |
| `migrations/014_friend_codes.sql` | Süreli arkadaş kodu: `friend_code_new` (5 dakikalık kod), `friend_code_mine`, `friend_code_find` (dakikada 10 deneme). `players.code` artık okunamaz |
| `migrations/015_google_links.sql` | Google ile giriş: `google_links` (Google `sub` ↔ oyuncu). `hesap` fonksiyonu: `google`, `google_kayit`, `google_bagla`, `google_durum`, Google ile `sil` ve `sifre`. Gerekli gizli değişken: `GOOGLE_CLIENT_IDS` (Web istemci kimliği) |
| `migrations/016_email_links.sql` | E-posta ile giriş: `email_links` (e-postanın HMAC özeti ↔ oyuncu; adres saklanmaz), `email_codes` (kod özeti, 10 dk), `app_secrets` (özet anahtarı). `hesap`: `ozellik`, `eposta_kod`, `eposta_giris`, `eposta_kurtar`, `eposta_kayit`, `eposta_bagla`, `eposta_durum`, `eposta_kaldir`. Kod göndermek için gizli değişkenler `SMTP_USER`, `SMTP_PASS` (Gmail uygulama şifresi). |
| `migrations/017_fruit_trees.sql` | Meyve ağaçları: 5, 10, … 40. seviyede açılan 8 ağaç (`buildings` içinde `cat: tree`, `fruit`, `ft`, `fxp`), 8 meyve (`items`, pazar tabanı). `act`: ağaç alınca `pt`, `pick` (meyve topla), `tclean` (çürüğü temizle), ağacı kaldırınca yarı iade. Siparişler sahip olunan ağaçların meyvesini isteyebilir; arkadaş çürümüş meyveyi canlandırabilir (`revives_guard`). Eski süs "Elma ağacı" adı "Süs ağacı" oldu. |
| `migrations/018_trees_forever.sql` | Ağaçlar kalıcı: meyve çürümez, toplanana kadar bekler (`pick` çürüme kontrolü yok, `tclean` kaldırıldı, ağaçta canlandırma yok). Toplam ağaç hakkı = seviye − 4 (`economy.treeFrom` = 5; 5. seviye 1, 6. seviye 2 …); tür başına sınır kalktı. Süs ağacı (`agac`) kaldırıldı: yeni çiftliklere konmaz, mevcut olanlar silindi ve her biri için 15 altın iade edildi. |
| `migrations/019_style.sql` | Yol seçimi: `economy.styleLv` (10) seviyesindeki oyuncu `styles` içinden birini seçer (köy ya da modern). Yalnızca binaların görünüşü değişir, kalıcıdır. Kayıtta `data.style`; `saves_guard` istemcinin yazmasını engeller, yalnızca `act` içindeki `style` işlemi yazar (seviye altı → `seviye`, ikinci seçim → `secildi`). `act` dönüşünde `style`; ziyaretçiler `farms.snap.style` ile görür. |
| `migrations/020_kervan.sql` | Kervan (toplu büyük sipariş): `game_config > kervan` (lv 15, 16 saat kalır, gittikten 4 saat sonra yenisi gelir, 3 çeşit × 2 sandık). Sandıklar sahip olunan üretimden seçilir; her sandık ayrı ödül, hepsi dolunca bonus ve kervan hemen yola çıkar. Kayıtta `data.kervan`, yalnızca `act` yazar: başta `bv_kervan` durumu ilerletir, `kfill {k}` sandık yükler (`kervan_yok`, `yuklu`, `yok`). |
| `functions/hesap` | Kayıt, giriş, şifre kurtarma, şifre değiştirme, çiftlik adı boş mu |

## Hesap akışı
- Oyuncudan e-posta alınmaz. Supabase Auth'un istediği adres sunucuda rastgele üretilir (`<uuid>@hesap.bereketvadisi.invalid`), kimseye gösterilmez, gerçek bir posta kutusu değildir.
- Şifreyi Supabase Auth tutar (bcrypt). Kurtarma kelimelerinin yalnızca PBKDF2 özeti `accounts` tablosunda durur; bu tabloyu yalnızca sunucu fonksiyonu okuyabilir.
- 5 yanlış denemede 30 sn (kurtarmada 60 sn) kilit. Hesap başına sayılır, IP kullanılmaz.

## Hile önleme (sunucuda)
- `player_days`: oyuncunun gün gün üretim ve canlandırma sayısı (gün Türkiye saatiyle).
- `report_prod(n)`: oyun üretim yaptıkça çağırır. `revive_status()`: `{day, noReward, banned}`.
- `revives` tablosuna yazarken tetikleyici: 10. "yalnızca canlandırma" gününde yazmayı reddeder, günde en çok 200 canlandırma.

## Panelden yapılacaklar (bir kez)
1. Authentication › Sign In / Providers › Email: **"Allow new users to sign up" kapalı**. Hesaplar yalnızca `hesap` fonksiyonuyla açılır; böylece kimse gerçek e-postasıyla doğrudan kayıt olamaz.
2. Authentication › Emails: e-posta gönderimi gerekmez (onay ve sıfırlama e-postası kullanılmıyor).
3. Gizli `service_role` anahtarı yalnızca Supabase'in içinde kalır, oyunun dosyalarına yazılmaz.

## Oyun verisini değiştirmek

1. Supabase panelinde Table Editor > `game_config` > satır 1 > `data` sütununu düzenle.
2. Oyunlar bir sonraki açılışta yeni veriyi alır. Telefonlar son okunan kopyayı saklar; internet yokken o kopyayla açılır.
3. Claude sayfasındaki deneme sürümü Supabase'e bağlanamaz; o sürüm aynı verinin bir kopyasını Claude veritabanında (`config/game`) okur. Supabase'de veri değişince bu kopyanın da güncellenmesi gerekir: Claude'a "Claude kopyasını güncelle" demen yeter.
