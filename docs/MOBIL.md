# Bereket Vadisi — mobil (APK) ve Supabase planı

## Dosya yapısı
- `index.html` — sadece arayüz iskeleti (HUD, alt bar, araç paneli, pencereler).
- `css/style.css` — tüm görünüm. Çentikli telefonlar için `env(safe-area-inset-*)` boşlukları hazır.
- **Oyun verisi sunucuda değil veritabanında.** Ürünler, ekinler, binalar ve tarifler, arazi genişletmeleri, seviye tablosu, ekonomi sabitleri, pazar ve hile kuralları Supabase'deki `game_config` tablosunun `data` sütununda durur. Alan anlamları aynı satırın `doc` sütununda. 57 tohumluk havuz `seed_catalog` tablosunda. Oyun açılışta bunları okur, telefonda bir kopyasını saklar (internet kesikse o kopyayla açılır). Statik sunucuda yalnızca arayüz (HTML, CSS, JS) var.
- `js/storage.js` — kayıt (`Store`) ve oylama (`Ratings`) katmanı. Oyun yalnızca bu arayüzü kullanır.
- `js/game.js` — oyun motoru (çizim, dokunma, üretim, siparişler, arayüz).

## Seviye sistemi (game_config → levels)
- `xp`: o seviyeyi bitirmek için gereken XP (25 · seviye^1.85, 5'e yuvarlı). 1→25, 5→490, 10→1770, 20→6380.
- `fields`: o seviyedeki en fazla tarla. Başlangıç 8; 4, 7, 11, 14, 18, 21, 25, 28, 32, 35, 39. seviyelerde +3.
- `coins`: seviyeye ulaşınca verilen altın (seviye × 20).

## APK (Capacitor ile)
Android projesi ayrı klasörde: `ciftlik-app` (Capacitor 9, API 37). Derleme, imzalama ve sürüm adımları o klasörün README dosyasında.
- `npm run sync` bu klasördeki index.html, css ve js'i uygulamaya kopyalar; oyun kodu tek yerde kalır.
- Yazı tipi (Baloo 2, SIL OFL) `css/fonts` içinde, oyunla birlikte gelir: internet olmadan da doğru görünür, Google'a istek gitmez.
- Android geri tuşu: önce açık pencereyi, sonra sekmeyi, ziyareti ve seçili aracı kapatır; en sonda uygulamayı arka plana alır.
- Uygulama yalnızca internet izni ister.

## Supabase (sonraki adım)
```sql
create table saves (
  user_id uuid primary key references auth.users on delete cascade,
  state jsonb not null,
  updated_at timestamptz not null default now()
);
create table ratings (
  user_id uuid primary key references auth.users on delete cascade,
  stars int not null check (stars between 1 and 5),
  updated_at timestamptz not null default now()
);
alter table saves enable row level security;
alter table ratings enable row level security;
create policy "kendi kaydı" on saves for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "oyları herkes görür" on ratings for select using (true);
create policy "kendi oyu" on ratings for insert with check (auth.uid() = user_id);
create policy "kendi oyunu değiştirir" on ratings for update using (auth.uid() = user_id);

-- Arkadaşlar ve çürüyen ekinler
create table players (user_id uuid primary key references auth.users on delete cascade, code text unique not null, name text not null, lv int not null default 1, updated_at timestamptz default now());
create table farms (user_id uuid primary key references auth.users on delete cascade, snapshot jsonb not null, updated_at timestamptz default now());
create table friends (user_id uuid references auth.users on delete cascade, friend_id uuid references auth.users on delete cascade, primary key (user_id, friend_id));
create table revives (id bigint generated always as identity primary key, from_id uuid not null references auth.users, to_id uuid not null references auth.users, field_id int not null, planted_at bigint not null, created_at timestamptz default now(), unique (from_id, to_id, field_id, planted_at));
create table forum_posts (id bigint generated always as identity primary key, user_id uuid not null references auth.users, parent_id bigint references forum_posts on delete cascade, title text, body text not null check (char_length(body) <= 1000), created_at timestamptz default now());
-- RLS: players/farms herkes okur, sahibi yazar; revives: from_id = auth.uid() ekler, to_id = auth.uid() okur; forum_posts herkes okur, sahibi ekler/siler.
-- Kayıtlar (etkinlik günlüğü) oyuncunun kendi kaydının içinde (state.log, son 200 olay) durur.
```

## Çürüme ve canlandırma kuralı
- Ekin `t` saniyede olgunlaşır, sonra `rot` (yoksa `t`) kadar taze kalır, ardından çürür.
- Çürümüş ekine sahibi dokunursa: temizle (ekin gider) ya da arkadaş beklesin.
- Arkadaş, sahibinin paylaştığı çiftlik görüntüsünü ziyaret eder; çürümüş tarlaya dokununca (tarla id + ekim zamanı) bir canlandırma kaydı gönderir. Sahibin oyunu bu kaydı görünce, ekin hâlâ aynı ekimse ve çürümüşse onu yeniden taze-olgun yapar. Ziyaretçi ekin başına `reviveCoins` altın + `reviveXp` XP alır.
- Supabase'e geçince hile önlemi: canlandırmayı bir veritabanı fonksiyonuyla (RPC) doğrulamak, ziyaretçi ödülünü sunucuda vermek.

## Geçiş
`js/storage.js` içinde `Store`, `Ratings` ve `Social` aynı arayüzle Supabase sürümleriyle değiştirilir; `js/game.js`'e dokunulmaz.

## Hesap: şifre + kurtarma kelimeleri (Supabase)
Artifact sürümünde şifre, oyunun bu cihazdaki kaydını korur; hesap platform kimliğine bağlıdır. Supabase sürümünde başka cihazdan giriş şöyle olur:

- Supabase Auth e-posta ister. Oyuncudan e-posta **istenmez**: sunucu her hesap için anlamsız bir iç adres üretir (`<rastgele>@hesap.bereket.invalid`). Bu adres kimseye gösterilmez ve gerçek bir kişiye ait değildir.
- Giriş: oyuncu çiftlik adını ve şifresini yazar → `login` edge function çiftlik adından iç adresi bulur → `signInWithPassword`.
- Kurtarma: oyuncu çiftlik adı + 4 kelime + yeni şifre gönderir → `recover` edge function `accounts.rh` özetini denetler → service role ile şifreyi değiştirir. Deneme sayısı hesap başına sınırlanır (IP ile değil).

```sql
create table accounts (
  id uuid primary key references auth.users on delete cascade,
  farm_key text unique not null,          -- çiftlik adı, küçük harf
  rs text not null, rh text not null,     -- kurtarma kelimeleri: tuz + özet
  fails int default 0, locked_until timestamptz
);
alter table accounts enable row level security; -- istemciye hiçbir politika açılmaz; yalnızca edge function okur
```

## Hile önleme: üretmeden yalnızca canlandırma
Kurallar `game_config > abuse` içinde (prodMin 5, noRewardDay 8, banDay 10).
- Bir gün içinde 5'ten az üretim (hasat, bina ürünü toplama, sipariş teslimi) yapıp en az bir canlandırma yapan oyuncu için o gün "yalnızca canlandırma" günü sayılır.
- Bu günler art arda 7 olunca, 8. günden itibaren canlandırma altın ve XP vermez (arkadaşın ekini yine canlanır).
- 10. günde canlandırma tamamen kapanır.
- Aynı gün 5 üretim yapılınca sayaç sıfırlanır. Ne üretim ne canlandırma yapılan günler sayacı değiştirmez.
- Artifact sürümünde sayaç oyuncunun cihazında tutulur ve gün, cihaz saatinden alınır; kararlı biri saati ya da kaydı kurcalayarak aşabilir. Supabase'de sayaç sunucuda tutulmalı (`player_days(player_id, day, prod, rev)` tablosu, gün sunucu saatiyle) ve ödül ile canlandırma izni edge function'da denetlenmeli. IP ya da cihaz kimliği kullanılmaz.
