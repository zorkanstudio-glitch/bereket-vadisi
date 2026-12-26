/* Bereket Vadisi — Supabase bağlantısı (APK ve web sürümü).
 * Claude sayfasında (window.claude varken) kullanılmaz; orada js/storage.js'teki Claude veritabanı çalışır.
 * Kütüphane yok: Supabase'in REST, Auth ve Edge Function uçlarıyla düz fetch.
 * Kişisel veri gönderilmez: yalnızca çiftlik adı, takma ad, şifre (TLS içinde, sunucuda bcrypt) ve kurtarma kelimeleri (sunucuda PBKDF2 özeti).
 */
(() => {
  const C = window.BV_CONFIG;
  /* Yalnızca APK (Capacitor: https://localhost), yerel deneme ve config'te adı geçen web adreslerinde açılır; Claude sayfasında kapalı kalır. */
  const ON = C && !window.claude && (/^(localhost|127\.0\.0\.1)$/.test(location.hostname) || location.protocol === 'capacitor:' || (C.hosts || []).includes(location.hostname));
  if (!ON) return;
  window.GameData0 = window.GameData;
  const KEY = C.supabaseKey, U = C.supabaseUrl;
  const RT = 'bv-rt';
  let at = null, rt = null, exp = 0, uid = null, refreshing = null;

  const readRT = () => { try { return sessionStorage.getItem(RT) || localStorage.getItem(RT); } catch (e) { return null; } };
  const keepRT = (t, remember) => {
    try {
      const persistent = remember == null ? !!localStorage.getItem(RT) : remember;
      sessionStorage.removeItem(RT); localStorage.removeItem(RT);
      if (t) (persistent ? localStorage : sessionStorage).setItem(RT, t);
    } catch (e) {}
  };
  const jwtSub = t => { try { return JSON.parse(atob(t.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (e) { return null; } };
  function setSession(s, remember) {
    at = s.access_token; rt = s.refresh_token; exp = Date.now() + ((s.expires_in || 3600) - 120) * 1000; uid = jwtSub(at);
    keepRT(rt, remember);
  }
  async function refresh() {
    if (refreshing) return refreshing;
    refreshing = (async () => {
      const t = rt || readRT(); if (!t) return false;
      const r = await fetch(U + '/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { apikey: KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: t }) });
      if (!r.ok) { if (r.status === 400 || r.status === 401) { keepRT(null); at = rt = uid = null; } return false; }
      setSession(await r.json()); return true;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  async function token() { if (!at || Date.now() > exp) await refresh(); return at; }

  /* Oyun verisi Supabase'deki game_config tablosundan gelir; çevrimdışıyken son okunan kopya kullanılır. */
  window.GameData = {
    async load() {
      const G = window.GameData0 || {};
      try {
        const r = await fetch(U + '/rest/v1/game_config?id=eq.1&select=data', { headers: { apikey: KEY } });
        if (r.ok) { const j = await r.json(); if (j[0] && j[0].data) return G.keepConfig ? G.keepConfig(j[0].data) : j[0].data; }
      } catch (e) { console.warn('oyun verisi', e); }
      return G.cachedConfig ? G.cachedConfig() : null;
    }
  };

  class ApiError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }
  async function api(path, opt = {}) {
    const go = async () => fetch(U + '/rest/v1/' + path, {
      method: opt.method || 'GET',
      headers: Object.assign({ apikey: KEY, Authorization: 'Bearer ' + (await token()), 'Content-Type': 'application/json' }, opt.prefer ? { Prefer: opt.prefer } : {}),
      body: opt.body ? JSON.stringify(opt.body) : undefined
    });
    let r = await go();
    if (r.status === 401 && await refresh()) r = await go();
    const txt = await r.text(); let j = null; try { j = txt ? JSON.parse(txt) : null; } catch (e) {}
    if (!r.ok) throw new ApiError((j && (j.message || j.error)) || 'hata', r.status);
    return j;
  }
  async function fn(op, body, auth) {
    const h = { 'Content-Type': 'application/json', apikey: KEY };
    if (auth) h.Authorization = 'Bearer ' + (await token());
    const r = await fetch(C.hesapFn, { method: 'POST', headers: h, body: JSON.stringify(Object.assign({ op }, body)) });
    let j = {}; try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j.ok && j.free === undefined) throw new ApiError(j.error || 'sunucu', r.status);
    return j;
  }

  /* ---------- Hesap ---------- */
  const ERR = {
    hatali: 'Çiftlik adı ya da şifre yanlış', bekle: 'Çok fazla deneme. Biraz bekleyip tekrar dene',
    ciftlik_alinmis: 'Bu çiftlik adı alınmış, başka bir ad dene', ciftlik_adi: 'Çiftlik adı 3–20 karakter olmalı: harf, rakam ve boşluk',
    takma_ad: 'Takma ad geçersiz', sifre_kisa: 'Şifre en az 6 karakter olmalı', sifre_uzun: 'Şifre en fazla 64 karakter olabilir',
    sifre_ciftlik: 'Şifre çiftlik adınla aynı olamaz', kelimeler: 'Kurtarma kelimeleri eksik', oturum: 'Oturum kapanmış, yeniden giriş yap',
    canlandirma_kapali: 'Canlandırma kapalı: üretim yapmadan yalnızca canlandırma yapıyorsun', gunluk_sinir: 'Bugünlük canlandırma sınırına ulaştın',
    curuk_var: 'Bu çiftlikte çürümüş ekin var, önce onları canlandır', bereketli: 'Bu ekine zaten bereket katıldı', curumemis: 'Bu ekine şu an yardım edilemez',
    kisisel_bilgi: 'Mesajda telefon numarası ya da e-posta olamaz', silinemedi: 'Hesap silinemedi, biraz sonra tekrar dene',
    kendi_kodun: 'Bu senin kodun', google: 'Google hesabı doğrulanamadı, tekrar dene', google_kapali: 'Google ile giriş henüz açık değil', google_cihaz: 'Google ile giriş bu cihazda tamamlanamadı. Çiftlik adın ve şifrenle girebilirsin',
    google_bagli: 'Bu Google hesabı zaten bir çiftliğe bağlı', google_baska: 'Bu Google hesabı başka bir çiftliğe bağlı', google_yok: 'Bu Google hesabına bağlı çiftlik yok',
    eposta_kapali: 'E-posta ile giriş henüz açık değil', eposta_adres: 'E-posta adresi geçersiz', eposta_bekle: 'Yeni kod için bir dakika bekle',
    eposta_gonderilemedi: 'E-posta gönderilemedi, adresi kontrol edip tekrar dene', eposta_hatali: 'E-posta ya da şifre yanlış',
    kod_yanlis: 'Kod yanlış, tekrar dene', kod_gecersiz: 'Kodun süresi doldu ya da çok kez yanlış girildi. Yeni kod iste',
    eposta_yok: 'Bu e-postaya bağlı çiftlik yok', eposta_bagli: 'Bu e-postaya bağlı bir çiftlik zaten var. E-postanla giriş yap',
    eposta_baska: 'Bu e-posta başka bir çiftliğe bağlı', degistirilemedi: 'Şifre değiştirilemedi, tekrar dene',
    kisa: 'Mesajın en az 5 karakter olmalı', gunluk_sinir_mesaj: 'Bugün çok mesaj gönderdin, yarın tekrar dene',
    coop_var: 'Zaten süren bir co-op görevin var', coop_yok: 'Co-op bulunamadı ya da kod yanlış', coop_bitti: 'Bu co-op görevi bitti',
    coop_arkadas: 'Bu co-op yalnızca kurucunun arkadaşlarına açık', coop_dolu: 'Bu co-op dolu', coop_kurucu: 'Başkaları katıldı, kurucu ayrılamaz',
    birlik_var: 'Zaten bir birliktesin', birlik_yok: 'Birlik bulunamadı', birlik_dolu: 'Birlik dolu', birlik_adi: 'Birlik adı 3–20 karakter olmalı: harf, rakam ve boşluk',
    birlik_alinmis: 'Bu birlik adı alınmış, başka bir ad dene', basvuru_sinir: 'Aynı anda en fazla 3 birliğe başvurabilirsin', lider_degil: 'Bunu yalnızca birlik lideri yapabilir',
    basvuru_yok: 'Başvuru artık yok', baska_birlikte: 'Bu oyuncu başka bir birliğe katılmış', gorev_var: 'Süren bir birlik görevi var',
    seviye: 'Seviyen henüz yetmiyor'
  };
  const say = e => ERR[e && e.code] || (e && e.status === 0 ? 'Sunucuya ulaşılamadı' : 'Bir sorun oldu, tekrar dene');
  const ready = (async () => { try { return await refresh(); } catch (e) { return false; } })();

  window.Account = {
    remote: true,
    message: say,
    ready: () => ready,
    signedIn: () => !!uid,
    uid: () => uid,
    async farmFree(farm) { return (await fn('ciftlik_bos', { farm })).free; },
    async register(d) { const j = await fn('kayit', d); setSession(j, true); return j; },
    async login(farm, password, remember) { const j = await fn('giris', { farm, password }); setSession(j, remember); return j; },
    async recover(farm, words, password) { const j = await fn('kurtar', { farm, words, password }); setSession(j, true); return j; },
    async changePassword(old, password, idToken) { await fn('sifre', idToken ? { id_token: idToken, password } : { old, password }, true); },
    /* Sunucuda açık olan giriş yolları: {google, eposta} */
    feats() { if (!this._f) this._f = fn('ozellik', {}).catch(() => { this._f = null; return {}; }); return this._f; },
    /* ---- E-posta ile giriş. Sunucu adresin kendisini değil yalnızca tek yönlü özetini saklar. ---- */
    async emailCode(email, purpose) { await fn('eposta_kod', { email, purpose }, purpose === 'bagla'); },
    async emailLogin(email, password, remember) { const j = await fn('eposta_giris', { email, password }); setSession(j, remember); return j; },
    async emailRecover(email, code, password) { const j = await fn('eposta_kurtar', { email, code, password }); setSession(j, true); return j; },
    async emailRegister(email, code, farm, nick, password) { const j = await fn('eposta_kayit', { email, code, farm, nick, password }); setSession(j, true); return j; },
    async emailLink(email, code) { await fn('eposta_bagla', { email, code }, true); },
    async emailUnlink() { await fn('eposta_kaldir', {}, true); },
    async emailStatus() { try { return await fn('eposta_durum', {}, true); } catch (e) { return { linked: false }; } },
    /* ---- Google ile giriş (yalnızca telefon uygulamasında). Sunucu yalnızca Google hesap kimliğini saklar. ---- */
    googleAvailable: () => !!(C.googleWebClientId && window.Capacitor && Capacitor.Plugins && Capacitor.Plugins.SocialLogin),
    async googleToken() {
      const SL = Capacitor.Plugins.SocialLogin;
      if (!this._gInit) { await SL.initialize({ google: { webClientId: C.googleWebClientId, mode: 'online' } }); this._gInit = true; }
      /* Kullanıcı vazgeçtiyse hata olduğu gibi gider (oyun sessizce kapatır); başka her Google hatası oyuncuya söylenir.
         "[16] Account reauth failed" gibi hatalar genelde uygulamanın imza parmak izi Google Cloud'da kayıtlı değilken gelir. */
      let r;
      try { r = await SL.login({ provider: 'google', options: {} }); }
      catch (e) { const m = String(e && (e.message || e.code) || ''); if (/cancel|iptal|vazgeç|aborted/i.test(m)) throw e; console.warn('google', m); const x = new ApiError('google_cihaz', 0); x.detail = m; throw x; }
      const t = r && r.result && r.result.idToken; if (!t) throw new ApiError('google', 401); return t;
    },
    /* {yeni:true, token} ise oyun çiftlik adı ister ve googleRegister çağırır */
    async google() { const t = await this.googleToken(); const j = await fn('google', { id_token: t }); if (j.yeni) return { yeni: true, token: t }; setSession(j, true); return j; },
    async googleRegister(token, farm, nick) { const j = await fn('google_kayit', { id_token: token, farm, nick }); setSession(j, true); return j; },
    async googleLink() { await fn('google_bagla', { id_token: await this.googleToken() }, true); },
    async googleStatus() { try { return await fn('google_durum', {}, true); } catch (e) { return { linked: false }; } },
    async deleteWithGoogle() {
      await fn('sil', { id_token: await this.googleToken() });
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('bereket-vadisi')) localStorage.removeItem(k); sessionStorage.clear(); } catch (e) {}
      keepRT(null); at = rt = uid = null;
    },
    /* Hesabı ve bütün oyun verisini sunucudan kalıcı olarak siler, bu cihazdaki kopyayı da temizler */
    async deleteAccount(farm, password) {
      await fn('sil', { farm, password });
      try { for (const k of Object.keys(localStorage)) if (k.startsWith('bereket-vadisi')) localStorage.removeItem(k); sessionStorage.clear(); } catch (e) {}
      keepRT(null); at = rt = uid = null;
    },
    async logout() {
      try { if (at) await fetch(U + '/auth/v1/logout?scope=local', { method: 'POST', headers: { apikey: KEY, Authorization: 'Bearer ' + at } }); } catch (e) {}
      keepRT(null); at = rt = uid = null;
    }
  };

  /* ---------- Oyun kaydı: sunucu + cihazda önbellek ---------- */
  const cacheKey = () => 'bereket-vadisi-sb-' + uid;
  let saveTimer = null, pending = null;
  const flush = async () => { if (!pending || !uid) return; const s = pending; pending = null;
    try { await api('saves', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { id: uid, data: s, updated_at: new Date().toISOString() } }); } catch (e) { pending = pending || s; } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { clearTimeout(saveTimer); flush(); } });
  window.addEventListener('pagehide', () => { if (pending && uid && at) navigator.sendBeacon && fetch(U + '/rest/v1/saves', { method: 'POST', keepalive: true, headers: { apikey: KEY, Authorization: 'Bearer ' + at, 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify({ id: uid, data: pending, updated_at: new Date().toISOString() }) }).catch(() => {}); });
  window.Store = {
    async load() {
      await ready; if (!uid) return null;
      try { const r = await api('saves?select=data&id=eq.' + uid); if (r && r[0]) return r[0].data; } catch (e) {}
      try { return JSON.parse(localStorage.getItem(cacheKey())); } catch (e) { return null; }
    },
    async save(state) {
      if (!uid) return;
      try { localStorage.setItem(cacheKey(), JSON.stringify(state)); } catch (e) {}
      pending = state; clearTimeout(saveTimer); saveTimer = setTimeout(flush, 1500);
    },
    async saveNow(state) { if (state) this.save(state); clearTimeout(saveTimer); await flush(); }
  };

  /* ---------- Oylar: çiftlik başına yıldız puanı. Kendi çiftliğinde kendi puanın görünür; ziyaret ettiğin çiftliğe oy verirsin ---------- */
  window.Ratings = (() => {
    let cb = null, farm = null, last = { n: 0, avg: 0, mine: 0 }, on = false, seq = 0;
    const pull = async () => {
      if (!uid) return; const my = ++seq;
      try {
        const r = await api('rpc/farm_rating', { method: 'POST', body: { f: farm || uid } });
        if (my !== seq) return;
        last = { n: +(r && r.n) || 0, avg: +(r && r.avg) || 0, mine: +(r && r.mine) || 0 }; on = true;
        if (cb) cb(last);
      } catch (e) {}
    };
    ready.then(() => { pull(); setInterval(pull, 60000); });
    return {
      perFarm: true,
      ready: () => on && !!uid,
      own: () => !farm || farm === uid,
      connect(f) { cb = f; f(last); },
      setFarm(f) { farm = f || null; seq++; last = { n: 0, avg: 0, mine: 0 }; if (cb) cb(last); pull(); },
      async vote(v) { const r = await api('rpc/farm_rate', { method: 'POST', body: { f: farm, v } }); last = { n: +r.n || 0, avg: +r.avg || 0, mine: +r.mine || 0 }; if (cb) cb(last); }
    };
  })();

  /* ---------- Arkadaşlar, canlandırma, forum ---------- */
  window.Social = (() => {
    const ok = (async () => { await ready; return !!uid; })();
    const fc = r => r && r.code ? { code: r.code, exp: Date.now() + (+r.left || 0) * 1000 } : null;
    const clean = v => String(v == null ? '' : v).slice(0, 40);
    const poll = (f, ms) => { f(); return setInterval(f, ms); };
    const wrap = p => p.catch(e => { throw Object.assign(new Error(say(e)), { code: e.code }); });
    return {
      wait: () => ok,
      ready: () => !!uid,
      me: () => ({ uid }),
      /* Süreli arkadaş kodu (5 dakika): {code, exp(ms)} */
      async newCode() { return fc(await wrap(api('rpc/friend_code_new', { method: 'POST', body: {} }))); },
      async myCode() { try { return fc(await api('rpc/friend_code_mine', { method: 'POST', body: {} })); } catch (e) { return null; } },
      async setProfile(p) { await api('players?id=eq.' + uid, { method: 'PATCH', prefer: 'return=minimal', body: { name: clean(p.name), lv: +p.lv || 1, t: new Date().toISOString() } }); },
      async findFarm() { return null; },            // çiftlik adı benzersizliğini sunucu denetler (Account.farmFree)
      async saveAccount() {},                        // şifre ve kelimeler sunucuda; cihazda özet tutulmaz
      async publishFarm(snap) { await api('farms', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal', body: { id: uid, snap, t: new Date().toISOString() } }); },
      async friendsIncoming() { const x = await wrap(api('rpc/friends_incoming', { method: 'POST', body: {} })); return (Array.isArray(x) ? x : []).map(r => ({ uid: r.uid, name: clean(r.name), lv: r.lv })); },
      async findByCode(c) { const x = await wrap(api('rpc/friend_code_find', { method: 'POST', body: { c: String(c).toUpperCase().trim() } })); return x && x.uid ? { uid: x.uid, name: clean(x.name), lv: x.lv } : null; },
      async profiles(ids) { const r = {}; if (!ids.length) return r; const rows = await api('players?select=id,name,farm,lv&id=in.(' + ids.map(encodeURIComponent).join(',') + ')');
        for (const x of rows || []) r[x.id] = { name: clean(x.name), farm: clean(x.farm), lv: x.lv }; return r; },
      async getFarm(id) { const r = await api('farms?select=snap&id=eq.' + encodeURIComponent(id)); return r && r[0] ? r[0].snap : null; },
      /* Akışlar: paylaşılmış nadir hayvan kayıtları (+ kendi paylaşılmamışlarım) ve tebrik ettiklerim. Yazma yalnızca act > share / cheer */
      async feed() { const [r, c] = await Promise.all([api('feed?select=id,uid,t,cheers,shared,shared_at,created&or=(shared.eq.true,uid.eq.' + uid + ')&order=created.desc&limit=200'), api('feed_cheers?select=post&uid=eq.' + uid + '&limit=1000')]);
        return { rows: (r || []).map(x => ({ id: +x.id, u: x.uid, t: x.t, n: +x.cheers, sh: !!x.shared, at: Date.parse(x.shared_at || x.created) })), mine: new Set((c || []).map(x => +x.post)) }; },
      async feedOne(id) { const r = await api('feed?select=id,uid,t,cheers,shared,shared_at,created&id=eq.' + (+id) + '&shared=eq.true'); const x = r && r[0];
        return x ? { id: +x.id, u: x.uid, t: x.t, n: +x.cheers, sh: true, at: Date.parse(x.shared_at || x.created) } : null; },
      /* Hediyeler: son günlerin gelen ve giden hediyeleri (yazma yalnızca act > gsend / gopen) */
      async gifts(since) { const r = await api('gifts?select=id,from_id,to_id,day,opened,t,got&or=(to_id.eq.' + uid + ',from_id.eq.' + uid + ')&day=gte.' + encodeURIComponent(since) + '&order=t.desc&limit=300');
        return (r || []).map(x => ({ id: +x.id, from: x.from_id, to: x.to_id, day: x.day, opened: !!x.opened, t: Date.parse(x.t), got: x.got || null })); },
      sendRevive(owner, f, pt) { return wrap(api('revives', { method: 'POST', prefer: 'return=minimal', body: { to_id: owner, field: f, pt } })); },
      onRevives(cb) { poll(async () => { if (!uid) return; try {
        const r = await api('revives?select=from_id,field,pt,t,k&to_id=eq.' + uid + '&order=t.desc&limit=300');
        cb((r || []).map(x => ({ from: x.from_id, f: x.field, pt: +x.pt, t: Date.parse(x.t), k: x.k || 'r', v: false })));
      } catch (e) {} }, 30000); },
      mktRows() { return api('market_listings?select=id,seller,item,q,price,t,exp,status,buyer,paid,seen&or=(status.eq.open,seller.eq.' + uid + ',buyer.eq.' + uid + ')&order=t.desc&limit=300').then(r => (r || []).map(x => Object.assign(x, { t: Date.parse(x.t), exp: Date.parse(x.exp) }))); },
      act(ops) { return api('rpc/act', { method: 'POST', body: { ops } }); },
      /* CO-OP: liste/pano, kur, katıl (id ya da kodla), ayrıl. Ödül act > coopclaim */
      wheelInfo() { return wrap(api('rpc/wheel_info', { method: 'POST', body: { v: 1 } })); }, // v:1 = hediye paketi dilimini tanıyor
      birlikInfo(ara) { return wrap(api('rpc/bl_info', { method: 'POST', body: { ara: ara || null } })); },
      birlikApply(id) { return wrap(api('rpc/bl_apply', { method: 'POST', body: { bid: id } })); },
      birlikUnapply(id) { return wrap(api('rpc/bl_unapply', { method: 'POST', body: { bid: id } })); },
      birlikDecide(u, ok) { return wrap(api('rpc/bl_decide', { method: 'POST', body: { who: u, ok: !!ok } })); },
      birlikKick(u) { return wrap(api('rpc/bl_kick', { method: 'POST', body: { who: u } })); },
      birlikSet(acik) { return wrap(api('rpc/bl_set', { method: 'POST', body: { acik: !!acik } })); },
      birlikLeave() { return wrap(api('rpc/bl_leave', { method: 'POST', body: {} })); },
      birlikStart(idx) { return wrap(api('rpc/bl_start', { method: 'POST', body: { idx } })); },
      turnuvaInfo() { return wrap(api('rpc/tr_info', { method: 'POST', body: {} })); },
      turnuvaKaydol(on) { return wrap(api('rpc/tr_kaydol', { method: 'POST', body: { on_: !!on } })); },
      coopList() { return wrap(api('rpc/coop_list', { method: 'POST', body: {} })); },
      coopCreate(idx, acc) { return wrap(api('rpc/coop_create', { method: 'POST', body: { idx, acc } })); },
      coopJoin(id, kod) { return wrap(api('rpc/coop_join', { method: 'POST', body: { cid: id || null, kod: kod || null } })); },
      coopLeave(id) { return wrap(api('rpc/coop_leave', { method: 'POST', body: { cid: id } })); },
      reportProd(n) { return api('rpc/report_prod', { method: 'POST', body: { n } }).catch(() => {}); },
      async reviveStatus() { try { return await api('rpc/revive_status', { method: 'POST', body: {} }); } catch (e) { return null; } },
      forumSubscribe(cb) { const pull = async () => { try {
          const r = await api('forum_posts?select=id,author,parent,title,body,t&order=t.desc&limit=500');
          cb((r || []).map(x => ({ id: String(x.id), title: x.title || '', body: x.body, re: x.parent ? String(x.parent) : null, t: Date.parse(x.t), u: x.author })));
        } catch (e) {} };
        pull(); setInterval(pull, 20000); this._forumPull = pull; },
      async forumPost(p) { await wrap(api('forum_posts', { method: 'POST', prefer: 'return=minimal', body: { title: p.re ? null : String(p.title || '').slice(0, 80), body: String(p.body || '').slice(0, 1000), parent: p.re ? +p.re : null } })); if (this._forumPull) this._forumPull(); },
      /* Şikâyet ve engelleme. Şikâyeti yalnızca oyunun sahibi görür; engellenen oyuncunun mesajları sunucudan hiç gelmez. */
      /* Bize ulaşın (contact tablosu): gönder, kendi mesajların ve yanıtlar, yanıtı gördüm */
      msgSend(kind, body, app) { return wrap(api('contact', { method: 'POST', prefer: 'return=minimal', body: { kind, body, app } })); },
      async msgMine() { const r = await api('contact?select=id,kind,body,t,reply,reply_t,seen,done&order=t.desc&limit=30'); return (r || []).map(x => Object.assign(x, { t: Date.parse(x.t), reply_t: x.reply_t ? Date.parse(x.reply_t) : null })); },
      msgSeen() { return api('rpc/msg_seen', { method: 'POST', body: {} }).catch(() => {}); },
      report(d) { return api('reports', { method: 'POST', prefer: 'return=minimal', body: { target: d.target, post: d.post ? +d.post : null, kind: d.kind, reason: d.reason } }).catch(e => { if (e.status === 409) return; throw Object.assign(new Error(say(e)), { code: e.code }); }); },
      async blocks() { const r = await api('blocks?select=blocked'); return (r || []).map(x => x.blocked); },
      async block(id) { await api('blocks', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: { blocked: id } }); if (this._forumPull) this._forumPull(); },
      async unblock(id) { await api('blocks?blocked=eq.' + encodeURIComponent(id), { method: 'DELETE', prefer: 'return=minimal' }); if (this._forumPull) this._forumPull(); },
      async forumDelete(id) { await api('forum_posts?id=eq.' + (+id), { method: 'DELETE', prefer: 'return=minimal' }); if (this._forumPull) this._forumPull(); }
    };
  })();
})();
