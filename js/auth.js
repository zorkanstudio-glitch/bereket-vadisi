/* Bereket Vadisi — şifre ve kurtarma kelimeleri yardımcıları.
 * Şifre ve kurtarma kelimeleri hiçbir yerde düz metin olarak saklanmaz:
 * yalnızca tuzlu PBKDF2-SHA256 özeti tutulur. Özetten şifre geri çıkarılamaz.
 * Supabase aşamasında aynı özetler sunucuda (accounts tablosu, yalnızca sahibine açık) tutulur.
 */
(() => {
  const WORDS = ('kalem köpek okyanus bulut kiraz elma armut ayva limon portakal mandalina karpuz kavun üzüm incir zeytin ' +
    'fındık ceviz badem kestane buğday mısır havuç patates soğan sarımsak domates biber patlıcan kabak pırasa ıspanak ' +
    'marul turp bezelye fasulye nohut mercimek pirinç ekmek peynir yoğurt bal reçel tereyağı süt yumurta çorba ' +
    'tavuk horoz kaz ördek hindi inek koyun keçi kuzu at eşek tavşan kedi fare sincap kirpi kaplumbağa kurbağa balık ' +
    'yunus balina martı leylek kartal baykuş serçe güvercin papağan arı kelebek uğurböceği karınca salyangoz ' +
    'deniz göl nehir dere şelale dağ tepe vadi ova orman ağaç yaprak dal kök çiçek gül lale papatya menekşe ' +
    'güneş ay yıldız gökyüzü yağmur kar dolu rüzgar fırtına şimşek gökkuşağı sis bahar yaz sonbahar kış ' +
    'sabah öğle akşam gece masa sandalye dolap kapı pencere çatı baca bahçe çit kuyu köprü yol patika ' +
    'kova tırmık kürek orak çapa sepet çuval fıçı değirmen ambar ahır kümes traktör tekerlek pusula fener ' +
    'kitap defter silgi cetvel makas iğne düğme şapka eldiven atkı çizme ceket gömlek kemer çanta şemsiye ' +
    'saat zil davul gitar keman flüt kemençe bilye uçurtma balon top oyuncak kale kule saray gemi kayık yelken ' +
    'çapa ada kumsal kum taş kaya mağara kristal elmas altın gümüş bakır demir kömür odun ateş duman kibrit ' +
    'mum lamba ayna tarak sabun havlu yastık yorgan halı kilim perde vazo tabak kaşık çatal bıçak tencere tava ' +
    'çaydanlık fincan bardak sürahi şişe kavanoz kutu sandık anahtar kilit zincir halat ip düdük pamuk yün ipek').split(' ');
  const LIST = [...new Set(WORDS)];

  const enc = new TextEncoder();
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
  const rnd = n => { const a = new Uint32Array(1); let x; do { crypto.getRandomValues(a); x = a[0]; } while (x >= Math.floor(4294967296 / n) * n); return x % n; };

  const Auth = {
    words: LIST,
    newSalt() { const a = new Uint8Array(16); crypto.getRandomValues(a); return hex(a); },
    recoveryWords(n = 4) { const out = []; while (out.length < n) { const w = LIST[rnd(LIST.length)]; if (!out.includes(w)) out.push(w); } return out; },
    suggestPassword() { return LIST[rnd(LIST.length)] + LIST[rnd(LIST.length)] + String(10 + rnd(90)); },
    normWords(s) { return String(s || '').toLocaleLowerCase('tr-TR').replace(/[^\p{L}]+/gu, ' ').trim().split(' ').filter(Boolean).join(' '); },
    /* Türkçe harfsiz klavyede de eşleşsin: ç→c, ğ→g, ı/İ→i, ö→o, ş→s, ü→u (listede bu yüzden çakışan kelime yok). */
    foldWords(s) { return Auth.normWords(String(s || '').replace(/I/g, 'i').replace(/İ/g, 'i')).replace(/[çğıöşü]/g, c => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c]); },
    async hash(secret, salt) {
      const key = await crypto.subtle.importKey('raw', enc.encode(String(secret)), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: 150000 }, key, 256);
      return hex(bits);
    },
    async make(password, words) { const ps = Auth.newSalt(), rs = Auth.newSalt();
      return { ps, ph: await Auth.hash(password, ps), rs, rh: await Auth.hash(Auth.foldWords(words), rs), wf: 1, t: Date.now() }; },
    async checkPassword(a, password) { return !!a && (await Auth.hash(password, a.ps)) === a.ph; },
    async checkWords(a, words) { if (!a) return false; if ((await Auth.hash(Auth.foldWords(words), a.rs)) === a.rh) return true; return !a.wf && (await Auth.hash(Auth.normWords(words), a.rs)) === a.rh; },
    async setPassword(a, password) { const ps = Auth.newSalt(); return Object.assign({}, a, { ps, ph: await Auth.hash(password, ps) }); }
  };
  window.Auth = Auth;
})();
