import type { CapacitorConfig } from '@capacitor/cli';

// Oyun https://localhost adresinde açılır; js/remote.js bunu görünce Supabase'e bağlanır.
const config: CapacitorConfig = {
  appId: 'com.bereketvadisi.app',
  appName: 'Bereket Vadisi',
  webDir: 'www',
  plugins: {
    SystemBars: { initialViewportFitValueHint: 'cover', style: 'DARK' },
    LocalNotifications: { smallIcon: 'ic_stat_bv', iconColor: '#4e9a2f' },
    // Google ile giriş. Facebook/Apple/Twitter paketlenmez (reklam kimliği izni de gelmez).
    SocialLogin: { providers: { google: true, facebook: false, apple: false, twitter: false } },
  },
};

export default config;
