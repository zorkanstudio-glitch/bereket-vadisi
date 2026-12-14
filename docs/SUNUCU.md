# Ekonomiyi cihazdan sunucuya taşıma planı

Amaç: altın, XP, seviye, ambar ve üretimi yalnızca sunucu (Supabase veritabanı fonksiyonları) değiştirsin. Oyuncu cihazındaki kaydı kurcalasa da kazanamasın.

## Nasıl çalışıyor
- Oyuncunun kaydı `saves.data` içinde. İstemci tam kaydı yazabilir ama `saves_guard` tetikleyicisi korunan alanları eski değerine geri koyar.
- Korunan alanlar yalnızca `act(ops)` fonksiyonuyla değişir. Oyun her işlemi önce ekranda uygular, kuyruğa koyar; yarım saniye içinde toplu gönderir. Sunucunun cevabı ekrandaki değerlerin yerine geçer.
- Saat sunucudan gelir: ekim zamanı sunucu saatiyle yazılır, oyun saat farkını her cevapta düzeltir.
- Oyunun bütün verisi (denge, ekinler, binalar, seviyeler, kurallar) yalnızca veritabanında, `game_config` tablosunda durur. Oyun da sunucudaki `act()` da aynı satırı okur; statik sunucuda veri dosyası yok. Değiştirmek için Supabase panelinde Table Editor > `game_config` > `data` düzenlenir. Yeni ekin, ürün ya da bina eklerken `data > order` listesine de eklenir (veritabanı anahtar sırasını korumaz, oyun listeleri bu sırayla gösterir).
- Oyunun bütün kararları veritabanında. Cihaz yalnızca ekranı çizer, dokunuşu `act()` işlemi olarak gönderir. Sunucu her işlemi kurala göre denetler; uymayanı `rej` listesinde gerekçesiyle geri çevirir (`altin`, `yer`, `seviye`, `yok`, `ambar`, `islem`…).
- Güvenilen işlemler (`coins`, `xp`, `give`, `field`) kapandı: gelirse `islem` diye reddedilir. Cihaz kendi kendine altın, XP ya da ürün yazamaz.

## Parçalar
| # | Kapsam | Durum |
|---|---|---|
| 1 | Altyapı (`act`, `saves_guard`, `game_config`, sunucu saati). Ekim, hasat, hasat XP'si, seviye ödülü | **Bitti** (004) |
| 2 | Market: tarla, bina, süs alımı; taşıma, silme ve iade; çit koyma, taşıma, kaldırma; arazi genişletme; ambar büyütme; ağaç/kaya temizleme. Yeni çiftlik de sunucuda kurulur | **Bitti** (008) |
| 3 | Binalar: üretim kuyruğu (malzeme düşme, süre sunucu saatiyle), ürün toplama | **Bitti** (008) |
| 4 | Siparişler: üretim, teslim ve değiştirme sunucuda. Panoda 9 yer; teslim edilen ya da değiştirilen siparişin yeri ödülü kadar bekler (1 altın = `orderWaitCoin` sn, 1 XP = `orderWaitXp` sn; şu an 2 ve 30), süre bitince sunucu yenisini koyar | **Bitti** (009, 012) |
| 5 | Canlandırma: `revives` satırı yazılınca sunucu ekinin gerçekten çürümüş olduğunu doğrular, tarlayı tazeler, canlandırana ödülü verir (üretmeden canlandıran oyuncuya ödül yok) | **Bitti** (009) |
| 6 | Kilit: güvenilen işlemler kapandı; üretim sayacı (`report_prod`) yalnızca sunucuda artar; çürümüş ekin temizleme (`clean`) denetlenir | **Bitti** (009) |

## `act()` işlemleri
`plant`, `harvest`, `clean`, `buy`, `move`, `rot`, `del`, `clear`, `fence`, `unfence`, `fmove`, `expand`, `upst`, `make`, `collect`, `deliver`, `trash`, `list`, `mkbuy`, `cancel`, `ack`. Cevapta oyuncunun tüm korunan durumu döner (altın, XP, seviye, ambar, nesneler, çitler, arazi, siparişler).

## Pazar yeri (005, 006)

Ambardan doğrudan satış yok. Oyuncu ürününü fiyatını kendisi koyarak pazara çıkarır, öbür oyuncular alır.

- **Kurallar** (game_config > market): aynı anda en çok 4 ilan, ilan 24 saat açık kalır, ilan başına en çok 10 adet.
- **Fiyat:** toplam fiyat en az taban × adet olmalı. Taban ekinde tohum fiyatı, işlenmiş üründe girdilerin tabanıdır. Tavan yok.
- **Ödeme:** alıcının ödediği altın, sunucuda doğrudan satıcının kaydına geçer. Satıcının oyunu bunu kayıtlara yazar ve `ack` ile görüldü işaretler.
- **Tüccar:** süresi dolan ilanı satıcının bir sonraki `act()` çağrısında tüccar alır. Ödediği tutar ürün değerinin %50'si, en az taban fiyattır ve hiçbir zaman ilan fiyatını geçmez.
- **Bilinen risk:** tavan olmadığı için bir oyuncu ikinci hesabındaki altını, değersiz bir ürünü pahalıya alarak öbür hesabına aktarabilir. Gerekirse bir tavan (örneğin ürün değerinin 10 katı) ya da günlük alım sınırı eklenebilir.
- **Claude sürümü:** sunucu yok; ilanlar `market/<uid>`, alımlar `mbuys/<uid>` belgelerinde tutulur. Satış, satıcının oyunu alımı görünce kesinleşir. Aynı ilanı iki kişi alırsa ilk alan kazanır, öbürüne iade edilir.

## Claude sürümü
Claude içinde açılan sürüm Supabase'e ulaşamaz; orada oyun kuralları cihazda işler. Telefon uygulaması ve kendi alan adın Supabase'i kullanır, kuralların tek sahibi orada veritabanıdır.
