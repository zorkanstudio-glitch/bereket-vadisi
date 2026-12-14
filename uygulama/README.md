# Bereket Vadisi — Android uygulaması

Oyunun kendisi deponun kök klasöründe (index.html, css, js). Bu proje onu Capacitor ile Android uygulamasına sarar.
Uygulama `https://localhost` adresinde açılır; oyun bunu görünce Supabase'e bağlanır. Bütün kurallar veritabanında.

## Derleme
Gerekenler: Node 24, Java 21, Android SDK (API 37, build-tools 37).

```bash
npm install
npm run sync                 # kök klasördeki oyundan www/ klasörünü yeniler ve Android'e kopyalar
cd android && ./gradlew assembleRelease bundleRelease
```
Çıktılar: `android/app/build/outputs/apk/release/app-release.apk` (telefona kurmak için),
`android/app/build/outputs/bundle/release/app-release.aab` (Play Store'a yüklemek için).

## Sürüm numarası
Her Play Store yüklemesinde `android/app/build.gradle` içindeki `versionCode` bir artırılır (`versionName` görünen sürüm).

## İmzalama
- Bilgisayarda: `keys/bereket-upload.jks` ve `keys/keystore.properties` (depoya girmez).
- GitHub'da: depo ayarlarındaki Secrets (bkz. kökteki README).
- Anahtar kaybolursa Play Console > Uygulama bütünlüğü bölümünden yükleme anahtarı sıfırlama istenebilir; yine de yedeği sakla.

## Simge ve açılış ekranı
`assets/` içindeki görsellerden üretilir: `npx capacitor-assets generate --android --iconBackgroundColor '#7cc35a' --splashBackgroundColor '#9fdcf5'`

## İzinler
İnternet ve bildirim (cihazda planlanan yerel bildirimler; kesin zamanlı alarm izni bilerek kaldırıldı). Konum, kişiler, kamera, reklam kimliği yok (bkz. ../docs/KVKK.md).
