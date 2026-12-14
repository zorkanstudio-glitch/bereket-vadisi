-- E-posta ile giriş. E-posta adresinin kendisi saklanmaz: yalnızca gizli anahtarlı tek yönlü özeti (HMAC-SHA256).
-- Girişte oyuncu adresi yazar, sunucu özetini alıp eşleştirir. Kod gönderirken de oyuncunun o an yazdığı adres kullanılır.
create table if not exists public.email_links (
  ekey text primary key,                                         -- e-postanın özeti
  uid uuid not null unique references auth.users on delete cascade,
  t timestamptz not null default now()
);
-- Doğrulama kodları (6 hane, 10 dakika, 5 deneme). Kodun kendisi değil özeti tutulur.
create table if not exists public.email_codes (
  ekey text primary key,
  purpose text not null check (purpose in ('kayit','kurtar','bagla')),
  uid uuid references auth.users on delete cascade,               -- 'bagla' için isteyen oyuncu
  ch text not null,
  tries int not null default 0,
  exp timestamptz not null,
  sent_at timestamptz not null default now(),
  hour_start timestamptz not null default now(),
  hour_n int not null default 1
);
alter table public.email_links enable row level security;
alter table public.email_codes enable row level security;
revoke all on public.email_links from anon, authenticated;
revoke all on public.email_codes from anon, authenticated;
-- Özetler için gizli anahtar: veritabanında üretilir, yalnızca sunucu işlevi (service role) okur.
create table if not exists public.app_secrets (k text primary key, v text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
insert into public.app_secrets (k, v) values ('email_pepper', encode(extensions.gen_random_bytes(32), 'hex')) on conflict (k) do nothing;
