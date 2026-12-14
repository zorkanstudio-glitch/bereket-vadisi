/* Bereket Vadisi — depolama katmanı.
 * Oyun kayıtları ve oylarla yalnızca buradaki iki nesne üzerinden konuşur:
 *   Store   : load() -> Promise<state|null>, save(state) -> Promise
 *   Ratings : ready() -> bool, connect(cb({n, avg, mine})), vote(1..5) -> Promise
 * Şimdi: kayıt tarayıcıda (localStorage), oylar Claude sayfasının ortak veritabanında.
 * İleride (APK + Supabase): aynı arayüzle supabaseStore / supabaseRatings yazılıp
 * aşağıdaki seçim satırları değiştirilecek; js/game.js'e dokunmak gerekmeyecek.
 */
(() => {
  const KEY = 'bereket-vadisi-v1';

  const localStore = {
    async load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } },
    async save(state) { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  };

  /* Supabase taslağı (APK aşamasında):
  const supabaseStore = (sb, userId) => {
    let timer = null, last = null;
    return {
      async load() { const { data } = await sb.from('saves').select('state').eq('user_id', userId).maybeSingle(); return data ? data.state : null; },
      async save(state) { // sık çağrılır: 3 sn'de bir yaz, yerelde de tut
        localStore.save(state); last = state; clearTimeout(timer);
        timer = setTimeout(() => sb.from('saves').upsert({ user_id: userId, state: last, updated_at: new Date().toISOString() }), 3000);
      }
    };
  };
  */

  const artifactRatings = (() => {
    let db = null, uid = null, cb = null, last = { n: 0, avg: 0, mine: 0 };
    (async () => {
      try {
        if (!window.claude || !claude.use) return;
        const d = await claude.use('db'), us = await claude.use('user');
        if (!d || !us) return;
        uid = await us.id(); db = d;
        db.collection('ratings').onSnapshot(qs => {
          let t = 0, n = 0, mine = 0;
          for (const doc of qs.docs) {
            const x = doc.data(), v = +x.s;
            if (!(v >= 1 && v <= 5)) continue;
            t += v; n++;
            if (doc.id === uid || x.u === uid) mine = v;
          }
          last = { n, avg: n ? t / n : 0, mine };
          if (cb) cb(last);
        }, () => {});
      } catch (e) {}
    })();
    return {
      ready: () => !!(db && uid),
      connect(f) { cb = f; f(last); },
      vote(v) { return db.doc('ratings/' + uid).set({ s: v, u: uid }); }
    };
  })();

  /* Arkadaşlık katmanı. Supabase karşılığı: players, farms, revives tabloları (docs/MOBIL.md).
   *   ready(), me() -> {uid, code}, setProfile({name, farm, lv}), findFarm(key), saveAccount(hashes), publishFarm(snapshot),
   *   findByCode(code) -> {uid, name, lv}|null, profiles([uid]) -> {uid: {name, lv, code}},
   *   getFarm(uid) -> snapshot|null, sendRevive(ownerUid, fieldId, pt), onRevives(cb([{from, f, pt, t, v}])),
   *   forumSubscribe(cb(posts)), forumPost({title, body, re}), forumDelete(id)
   */
  const artifactSocial = (() => {
    let db = null, uid = null, code = '', cexp = 0, out = null, chain = Promise.resolve();
    const CL = 5 * 60000, rndCode = () => { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', b = new Uint8Array(6); crypto.getRandomValues(b); return Array.from(b, x => A[x % 32]).join(''); };
    const ok = (async () => {
      try {
        if (!window.claude || !claude.use) return false;
        const d = await claude.use('db'), us = await claude.use('user');
        if (!d || !us) return false;
        uid = await us.id(); db = d;
        try { const sn = await db.doc('players/' + uid).get(); if (sn.exists && +sn.data().cexp > Date.now()) { code = sn.data().code; cexp = +sn.data().cexp; } } catch (e) {}
        return true;
      } catch (e) { return false; }
    })();
    let mine = null, fchain = Promise.resolve();
    const forumWrite = f => (fchain = fchain.catch(() => {}).then(async () => {
      if (!mine) { const sn = await db.doc('forum/' + uid).get(); mine = sn.exists ? (sn.data().posts || []).slice() : []; }
      mine = f(mine); await db.doc('forum/' + uid).set({ u: uid, posts: mine });
    }));
    const push = item => (chain = chain.catch(() => {}).then(async () => { // sırayla yaz: üst üste yazma yarışını önler
      if (!out) { const sn = await db.doc('revives/' + uid).get(); out = sn.exists ? (sn.data().items || []).slice() : []; }
      out.push(item); out = out.slice(-150);
      await db.doc('revives/' + uid).set({ u: uid, items: out });
    }));
    const clean = v => String(v == null ? '' : v).slice(0, 24);
    return {
      wait: () => ok,
      ready: () => !!(db && uid),
      me: () => ({ uid }),
      async myCode() { return code && cexp > Date.now() ? { code, exp: cexp } : null; },
      async newCode() { const sn = await db.doc('players/' + uid).get(); const x = sn.exists ? sn.data() : { u: uid };
        code = rndCode(); cexp = Date.now() + CL; await db.doc('players/' + uid).set(Object.assign({}, x, { u: uid, code, cexp })); return { code, exp: cexp }; },
      async setProfile(p) { const farm = clean(p.farm); await db.doc('players/' + uid).set({ u: uid, code: cexp > Date.now() ? code : '', cexp, name: clean(p.name), farm, fk: farm.toLocaleLowerCase('tr-TR'), lv: +p.lv || 1, t: Date.now() }); },
      async findFarm(key) { const qs = await db.collection('players').where('fk', '==', String(key)).get(); const d = qs.docs[0]; if (!d) return null; const x = d.data(); return { uid: x.u || d.id, name: clean(x.name) }; },
      /* Şifre ve kurtarma kelimelerinin yalnızca özetleri; bu belgeyi oyuncunun kendisinden başkası okuyamaz. */
      async saveAccount(a) { await db.doc('accounts/' + uid).set({ ps: a.ps, ph: a.ph, rs: a.rs, rh: a.rh, t: a.t || Date.now() }); },
      async publishFarm(snap) { await db.doc('farms/' + uid).set({ u: uid, t: Date.now(), s: JSON.stringify(snap) }); },
      async findByCode(c) {
        const qs = await db.collection('players').where('code', '==', String(c).toUpperCase().trim()).get();
        const d = qs.docs.find(d => +d.data().cexp > Date.now()); if (!d) return null; const x = d.data();
        if ((x.u || d.id) === uid) throw new Error('Bu senin kodun'); return { uid: x.u || d.id, name: clean(x.name), lv: +x.lv || 1 };
      },
      async profiles(ids) {
        const r = {}; await Promise.all(ids.map(async id => { try { const sn = await db.doc('players/' + id).get(); if (sn.exists) { const x = sn.data(); r[id] = { name: clean(x.name), farm: clean(x.farm), lv: +x.lv || 1 }; } } catch (e) {} })); return r;
      },
      async getFarm(id) { const sn = await db.doc('farms/' + id).get(); if (!sn.exists) return null; try { return JSON.parse(sn.data().s); } catch (e) { return null; } },
      sendRevive(owner, f, pt) { return push({ to: owner, f, pt, t: Date.now() }); },
      /* Forum: her oyuncunun mesajları kendi belgesinde (forum/<uid>.posts). Supabase'te forum_posts tablosu olur. */
      forumSubscribe(cb) {
        db.collection('forum').onSnapshot(qs => {
          const all = [];
          for (const d of qs.docs) { const x = d.data(), u = x.u || d.id; for (const p of x.posts || []) if (p && p.id) all.push({ id: String(p.id), title: String(p.title || '').slice(0, 80), body: String(p.body || '').slice(0, 1000), re: p.re ? String(p.re) : null, t: +p.t || 0, u }); }
          cb(all);
        }, () => {});
      },
      forumPost(p) { return forumWrite(list => { list.push({ id: uid.slice(0, 8) + '-' + Date.now().toString(36), title: String(p.title || '').slice(0, 80), body: String(p.body || '').slice(0, 1000), re: p.re || null, t: Date.now() }); return list.slice(-300); }); },
      forumDelete(id) { return forumWrite(list => list.filter(x => x.id !== id)); },
      /* Claude sürümü: şikâyet ve engelleme bu cihazda tutulur (sunucu yok). Telefon uygulamasında Supabase'e gider. */
      local: true,
      async report() {},
      async blocks() { try { return JSON.parse(localStorage.getItem('bv-blocks') || '[]'); } catch (e) { return []; } },
      async block(id) { const l = await this.blocks(); if (!l.includes(id)) l.push(id); localStorage.setItem('bv-blocks', JSON.stringify(l)); },
      async unblock(id) { localStorage.setItem('bv-blocks', JSON.stringify((await this.blocks()).filter(x => x !== id))); },
      /* Pazar yeri: her satıcının ilanları market/<uid>, her alıcının alımları mbuys/<uid> belgesinde.
         Satış, satıcının oyunu alımı görüp onaylayınca kesinleşir; aynı ilanı iki kişi alırsa ilk alan kazanır, diğerine iade edilir. */
      async mktGet() {
        const [ls, bs] = await Promise.all([db.collection('market').get(), db.collection('mbuys').get()]);
        const listings = [], buys = [];
        for (const d of ls.docs) { const x = d.data(), u = x.u || d.id; for (const l of x.items || []) if (l && l.id) listings.push(Object.assign({}, l, { seller: u })); }
        for (const d of bs.docs) { const x = d.data(), u = x.u || d.id; for (const b of x.items || []) if (b && b.lid) buys.push(Object.assign({}, b, { u })); }
        return { listings, buys };
      },
      mktSetMine(list) { return db.doc('market/' + uid).set({ u: uid, items: list.slice(-60) }); },
      mktSetBuys(list) { return db.doc('mbuys/' + uid).set({ u: uid, items: list.slice(-100) }); },
      onRevives(cb) {
        db.collection('revives').onSnapshot(qs => {
          const list = [];
          for (const d of qs.docs) { const x = d.data(), from = x.u || d.id; for (const it of x.items || []) if (it && it.to === uid) list.push({ from, f: it.f, pt: it.pt, t: it.t, v: !!it.v }); }
          cb(list);
        }, () => {});
      }
    };
  })();

  /* Oyun verisi (ekinler, fiyatlar, binalar, seviyeler, kurallar) sunucuda değil veritabanında durur.
     Claude sayfasında: Claude veritabanındaki config/game belgesi (Supabase'deki game_config'in kopyası).
     Bağlantı yoksa son okunan kopya kullanılır. */
  const CFG = 'bv-config';
  const cachedConfig = () => { try { return JSON.parse(localStorage.getItem(CFG)); } catch (e) { return null; } };
  const keepConfig = d => { try { localStorage.setItem(CFG, JSON.stringify(d)); } catch (e) {} return d; };
  window.GameData = {
    cachedConfig, keepConfig,
    async load() {
      try {
        if (window.claude && claude.use) {
          const d = await claude.use('db');
          const s = d && await d.doc('config/game').get();
          const x = s && s.exists && s.data();
          if (x && x.json) return keepConfig(JSON.parse(x.json));  /* metin olarak saklanır: belge anahtarlarında H ve h aynı sayılıyor */
        }
      } catch (e) { console.warn('oyun verisi', e); }
      return cachedConfig();
    }
  };

  window.Store = localStore;
  window.Social = artifactSocial;
  window.Ratings = artifactRatings;
})();
