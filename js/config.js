/* Sunucu ayarı. Bu iki değer gizli değildir; her oyuncunun tarayıcısında zaten görünür.
   Gizli "service role" anahtarı ASLA buraya ya da oyunun herhangi bir dosyasına yazılmaz. */
window.BV_CONFIG = {
  supabaseUrl: 'https://rugvwkwlclsxggqfgtnr.supabase.co',
  supabaseKey: 'sb_publishable_PNqWNtmcMEyP21fzOcAUqg_P8slrHOh',
  hosts: [],   // oyunu bir web adresinde yayınlarsan buraya ekle, ör. 'bereketvadisi.com'
  hesapFn: 'https://rugvwkwlclsxggqfgtnr.supabase.co/functions/v1/hesap',
  // Google ile giriş: Google Cloud'daki "Web application" istemci kimliği (gizli değil). Boşsa düğme görünmez.
  // Ödüllü reklam (AdMob): ölü ekini canlandırma. Gerçek reklam birimi.
  admob: { rewardId: 'ca-app-pub-6048875094256377/9541205139', testing: false },
  googleWebClientId: '1063989480713-dat7jmjqph03ig295ffghdg8brii752e.apps.googleusercontent.com'
};
