# Bereket Vadisi

Özgün, izometrik bir çiftlik oyunu. Oyunun bütün kuralları (altın, deneyim, ekim, sipariş, pazar) Supabase veritabanında çalışır; uygulama yalnızca ekranı çizer ve isteği gönderir.

| Klasör | İçerik |
|---|---|
| `index.html`, `css/`, `js/` | Oyun |
| `supabase/` | Veritabanı geçişleri (`migrations/`) ve `hesap` fonksiyonu |
| `uygulama/` | Android uygulaması (Capacitor) |
| `site/` | Gizlilik politikası ve hesap silme sayfası (GitHub Pages) |
| `magaza/` | Google Play mağaza metinleri, form cevapları ve görseller |
| `docs/` | KVKK kuralları, sunucu ve mobil notları |

## Kişisel veri
Oyun gerçek ad, e-posta, telefon, IP adresi ya da cihaz kimliği istemez ve saklamaz. Kurallar: [`docs/KVKK.md`](docs/KVKK.md).

## GitHub'da derleme
`Actions → Android → Run workflow` imzalı AAB ve APK üretir. Gereken gizli değişkenler (Settings → Secrets and variables → Actions):

| Ad | Değer |
|---|---|
| `BV_KEYSTORE_BASE64` | Yükleme anahtarı dosyasının base64 hali |
| `BV_KEYSTORE_PASSWORD` | Anahtar deposu şifresi |
| `BV_KEY_ALIAS` | `upload` |
| `BV_KEY_PASSWORD` | Anahtar şifresi |

Anahtar dosyası ve şifreler hiçbir zaman depoya konmaz.

## Site
`site/` klasörü her değiştiğinde `Site` iş akışı GitHub Pages'e yayınlar (Settings → Pages → Source: GitHub Actions).
