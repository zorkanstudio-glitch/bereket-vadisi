-- 015: Google ile giriş.
-- Google hesabının kimliği (sub) ile oyuncu hesabı eşleşir. E-posta, ad ve fotoğraf saklanmaz:
-- Google'ın gönderdiği kimlik belgesi `hesap` fonksiyonunda doğrulanır, yalnızca sub alınır.
create table if not exists public.google_links (
  sub text primary key,
  uid uuid not null unique references auth.users on delete cascade,
  t   timestamptz not null default now()
);
alter table public.google_links enable row level security;   -- politika yok: yalnızca hesap fonksiyonu erişir
revoke all on public.google_links from anon, authenticated;
