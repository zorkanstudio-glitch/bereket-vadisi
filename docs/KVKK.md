# Bereket Vadisi — KVKK: yapılmayacaklar ve uyarılacaklar listesi

Bu liste projenin kalıcı kuralıdır. Bu oyuna eklenen her özellik önce bu listeye göre kontrol edilir. Listeye aykırı bir istek gelirse yapılmaz ve isteyen kişi uyarılır.

> Bu belge hukuki görüş değildir. Uygulama mağazaya çıkmadan önce aydınlatma metni ve gizlilik politikası bir KVKK avukatına kontrol ettirilmelidir.

## Asla istenmeyecek ve saklanmayacak bilgiler
- Gerçek ad ve soyad. Oyuncu adı her zaman uydurma bir takma addır. Takma ad listeden seçilir ya da oyuncu kendisi yazar. Kendisi yazarsa gerçek adı olmadığını onaylar.
- Telefon numarası, e-posta adresi, açık adres, konum, şehir.
- TC kimlik numarası, doğum tarihi, yaş, cinsiyet.
- Fotoğraf, ses, video, kamera ya da mikrofon erişimi.
- Rehber, arkadaş listesi içe aktarma, sosyal medya hesabı bağlama.
- Ödeme ve banka bilgisi. Uygulama içi satın alma gelirse bu iş mağazanın (Google Play) ödeme sistemine bırakılır, kart bilgisi hiç görülmez.
- Cihaz kimliği (IMEI, reklam kimliği), parmak izi alma, cihaz tarama.
- Reklam ya da analiz amaçlı izleme kodları. Eklenecekse önce bu liste güncellenir ve açık rıza alınır.

## IP adresi
- **IP adresi tutulmaz.** Oyunun veritabanına, kayıtlarına ya da hiçbir tablosuna IP adresi yazılmaz. Hile tespiti dahil hiçbir amaçla kullanılmaz.
- IP adresi KVKK'ya göre kişisel veridir. Bu kurala aykırı bir istek gelirse yapılmaz ve uyarılır.
- Supabase'de, Auth'un oturum (`auth.sessions`) ve denetim (`auth.audit_log_entries`) tablolarına yazdığı IP adresi ve tarayıcı bilgisi bir tetikleyiciyle yazılırken silinir (`supabase/migrations/002_ip_scrub.sql`).
- Supabase aşamasında altyapı sağlayıcısının kendi sunucu kayıtlarında IP adresleri kendiliğinden geçer. Bunlar oyunun verisine taşınmaz. Kayıt saklama süresi en kısaya çekilir ve aydınlatma metninde belirtilir.

## Giriş (hesap) kuralı
- E-posta, telefon ya da sosyal medya hesabıyla giriş **yapılmaz**.
- Kayıtta oyuncu üç şey alır: **çiftlik adı** (girişte kullanılır), **şifre** (oyun önerir, oyuncu değiştirebilir, sonra oyun içinden de değiştirebilir) ve **4 kurtarma kelimesi** (ör. kalem köpek okyanus bulut).
- Kurtarma kelimeleri **değiştirilemez** ve bir kez gösterilir. Şifreyi unutan oyuncu kelimeleri girip yeni şifre belirler.
- Şifre ve kelimeler **hiçbir yerde açık hâliyle saklanmaz**. Yalnızca tuzlu özetleri (PBKDF2-SHA256, 150.000 tur) tutulur. Biz de dahil kimse kelimeleri ya da şifreyi geri okuyamaz; yalnızca doğru girilip girilmediği denetlenir.
- Şifre ve kelimeler kaybolursa hesap **kurtarılamaz**. Bu, kayıt ekranında açıkça yazar. Destek ekibi "kimliğini kanıtla" diyerek kişisel bilgi **istemez**; çünkü bu, toplamamaya söz verdiğimiz bilgiyi toplamak olur.
- Şifre ya da çiftlik adı alanlarına gerçek ad, telefon, e-posta yazılmaması uyarılır. Çiftlik adında kişisel bilgi denetimi yapılır.
- Hesap kimliği takma adlıdır (pseudonim). Takma adlı veri de kişisel veri sayılabilir; bu yüzden tutulanlar en azda tutulur ve aydınlatma metninde yazılır.
- 5 yanlış şifre denemesinden sonra 30 sn bekletilir (kurtarmada 60 sn). Bunun için de IP adresi kullanılmaz.

## Oyunun tuttuğu bilgiler (tam liste)
| Bilgi | Nerede | Neden |
|---|---|---|
| Takma ad (uydurma ad + soyad) | ortak veritabanı (`players`) | Arkadaşların ve forumun görmesi |
| Google hesap kimliği (yalnızca Google ile giren ya da bağlayan oyuncular) | `google_links` (doğrudan okunamaz) | Google ile giriş |
| E-posta adresinin HMAC-SHA256 özeti (yalnızca e-posta bağlayanlar); adresin kendisi yok | `email_links` (doğrudan okunamaz) | E-posta ile giriş, şifre yenileme |
| Doğrulama kodunun özeti, en çok 10 dk (+1 saat sayaç) | `email_codes` (doğrudan okunamaz) | E-posta doğrulama |
| Arkadaş kodu (6 harf, oyuncu "Kod üret"e basınca üretilir, 5 dakika geçerli) | `friend_codes` (doğrudan okunamaz; kod yalnızca arama fonksiyonuyla, dakikada 10 deneme sınırıyla bulunur) | Arkadaş ekleme |
| Kod arama denemelerinin zamanı (1 saat sonra silinir) | `friend_code_tries` | Kod tahmin etmeyi engelleme |
| Çiftlik adı | `players` | Giriş ve arkadaş listesi |
| Seviye | `players` | Arkadaş listesinde gösterme |
| Şifre ve kurtarma kelimelerinin özetleri (hash + tuz) | `accounts` (yalnızca oyuncunun kendisi okur) ve oyuncunun cihazı | Yetkisiz girişi engelleme, şifre kurtarma |
| Çiftlik görüntüsü (tarla, bina, çit yerleşimi, ekim zamanları) | `farms` | Arkadaş ziyareti |
| Canlandırma kayıtları (kim, hangi tarla, ne zaman) | `revives` | Çürüyen ekini canlandırma |
| Yıldız oyu (1–5) | `ratings` | Oyun puanı |
| Forum mesajları | `forum` | Topluluk |
| Oyun kaydı (altın, ambar, siparişler, gelir-gider listesi) | `saves` (yalnızca oyuncunun kendisi okur) ve cihazdaki kopya | Oyunun devam etmesi, hile önleme |
| Pazar ilanları | `market_listings` | Oyuncular arası alışveriş |
| Şikâyetler (şikâyet eden, şikâyet edilen, mesaj no, sebep, zaman) | `reports` (oyuncular okuyamaz, yalnızca yönetici) | Moderasyon |
| Engellenen oyuncular | `blocks` (yalnızca engelleyen görür) | Engellenenin mesajlarını gizleme |

Platform kullanıcı kimliği (Claude, ileride Supabase) yalnızca kimin hangi kaydı yazdığını ayırmak için kullanılır. Ekranda gösterilmez.

Bildirimler (Ayarlar sekmesi) telefonun kendi yerel bildirim sistemiyle planlanır. Uzaktan bildirim (FCM) kullanılmaz; bu yüzden cihaz kimliği ya da bildirim anahtarı hiçbir yerde saklanmaz. Bildirim seçimleri yalnızca cihazda (`bv-bildirim`) durur.

Giriş ekranı, bu cihazda girilen çiftlik adlarını (en çok 6, şifre değil) yalnızca cihazda (`bv-ciftlikler`) hatırlar; oyuncu listeden kaldırabilir. Sunucuya gitmez.

**Google ile giriş** (14 Aralık 2026, geliştiricinin kararıyla eklendi): Google'ın kimlik belgesi `hesap` fonksiyonunda doğrulanır; yalnızca Google hesap kimliği (`sub`) `google_links` tablosuna yazılır. Belgedeki e-posta, ad ve fotoğraf sunucuya ulaşır ama hiçbir yere kaydedilmez. Gizlilik politikası ve Play Veri güvenliği formu buna göre güncellendi.

**E-posta ile giriş** (14 Aralık 2026, geliştiricinin kararıyla eklendi): Adres saklanmaz; `app_secrets.email_pepper` anahtarıyla HMAC özeti `email_links`'e yazılır. Kod göndermek için yalnızca oyuncunun o an yazdığı adres kullanılır, gönderim Gmail SMTP ile (`SMTP_USER`/`SMTP_PASS` gizli değişkenleri). Adrese bağlı çiftlik olup olmadığı kod istenirken söylenmez. Kod 6 hane, 10 dk, 5 deneme; adres başına dakikada 1, saatte 5 kod.

## Ekranda uygulanan korumalar
- **Kayıt ekranı:** "Gerçek adını yazma" uyarısı var. Ad ve soyad yalnızca harften oluşur, 2–14 karakterdir, rakam ve işaret kabul edilmez. Böylece telefon numarası ya da e-posta yazılamaz. Ad elle yazılırsa "gerçek adım değil" onayı istenir.
- **Forum:** E-posta ya da 10 ve daha fazla rakamdan oluşan metin (telefon, TC kimlik numarası) içeren mesaj gönderilemez. Formda kişisel bilgi paylaşmama uyarısı vardır.
- **Kayıtlar:** Arkadaş yardımları sekmesi yalnızca eylemleri gösterir (canlandırma). Kimin ne zaman ziyaret ettiği tek başına kaydedilmez.

## Yayından önce yapılacaklar (APK)
- Aydınlatma metni ve gizlilik politikası hazırlanır. Uygulama içinde ve Google Play sayfasında bağlantısı verilir.
- Google Play "Veri güvenliği" formu bu tabloya göre doldurulur.
- ✅ Hesap ve veri silme: Arkadaşlarım → Hesabım → "Hesabımı sil" (şifre + onay kutusu). `hesap` fonksiyonunun `sil` işlemi oyuncuyu Supabase Auth'tan siler; bütün tablolar bu kayda bağlı olduğu için hepsi birlikte silinir. Başkasından alınmış pazar ilanlarında alıcı alanı boşaltılır.
- ✅ Şikâyet ve engelleme: forum mesajında "Şikâyet" ve "Engelle", arkadaş çiftliği ziyaretinde "Şikâyet". Üç farklı oyuncunun şikâyet ettiği mesaj otomatik gizlenir (yazarı görmeye devam eder). Bir oyuncu günde en çok 30 şikâyet gönderebilir.
- **Moderasyon (yönetici işi):** Supabase → Table Editor → `reports` tablosu `done = false` satırları. Haklı şikâyette mesajı silin ya da `forum_posts.hidden = true` bırakın; haksızsa `hidden = false` yapın. İncelenen şikâyette `done = true` yapın. Uygunsuz çiftlik adında oyuncu hesabı silinebilir.
- 13 yaş altı kullanıcı politikası belirlenir (Google Play Aileler politikası).
