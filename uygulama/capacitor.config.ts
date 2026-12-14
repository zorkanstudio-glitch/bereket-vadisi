import type { CapacitorConfig } from '@capacitor/cli';

// Oyun https://localhost adresinde açılır; js/remote.js bunu görünce Supabase'e bağlanır.
const config: CapacitorConfig = {
  appId: 'com.bereketvadisi.app',
  appName: 'Bereket Vadisi',
  webDir: 'www',
  plugins: {
    SystemBars: { initialViewportFitValueHint: 'cover', style: 'DARK' },
  },
};

export default config;
