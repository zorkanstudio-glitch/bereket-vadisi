/* Sunucu ayarı. Bu iki değer gizli değildir; her oyuncunun tarayıcısında zaten görünür.
   Gizli "service role" anahtarı ASLA buraya ya da oyunun herhangi bir dosyasına yazılmaz. */
window.BV_CONFIG = {
  supabaseUrl: 'https://rugvwkwlclsxggqfgtnr.supabase.co',
  supabaseKey: 'sb_publishable_PNqWNtmcMEyP21fzOcAUqg_P8slrHOh',
  hosts: [],   // oyunu bir web adresinde yayınlarsan buraya ekle, ör. 'bereketvadisi.com'
  hesapFn: 'https://rugvwkwlclsxggqfgtnr.supabase.co/functions/v1/hesap',
  // Google ile giriş: Google Cloud'daki "Web application" istemci kimliği (gizli değil). Boşsa düğme görünmez.
  // Ödüllü reklam (AdMob). Şimdilik Google'ın deneme kimliği: gerçek reklam gösterilmez, para kazandırmaz.
  // AdMob hesabı açılınca rewardId gerçek "Ödüllü" reklam birimi kimliğiyle değiştirilir ve testing: false yapılır.
  admob: { rewardId: 'ca-app-pub-3940256099942544/5224354917', testing: true },
  googleWebClientId: '1063989480713-dat7jmjqph03ig295ffghdg8brii752e.apps.googleusercontent.com'
};
