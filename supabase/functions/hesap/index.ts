// Bereket Vadisi hesap işlemleri: kayıt, giriş, şifre kurtarma, şifre değiştirme, hesap silme, Google ve e-posta ile giriş.
// Supabase Auth'un istediği adres sunucuda rastgele üretilir ve kimseye gösterilmez.
// E-posta ile girişte adresin kendisi saklanmaz: yalnızca gizli anahtarlı tek yönlü özeti (HMAC) tutulur.
// Adres yalnızca oyuncu yazdığı anda, doğrulama kodu göndermek için kullanılır.
// Google ile girişte Google'ın kimlik belgesi doğrulanır ve yalnızca Google hesap kimliği (sub) saklanır;
// belgedeki e-posta, ad ve fotoğraf hiçbir yere yazılmaz.
// Kurtarma kelimelerinin yalnızca PBKDF2 özeti saklanır. IP adresi okunmaz, yazılmaz.
import { createClient } from "npm:@supabase/supabase-js@2";
import { createRemoteJWKSet, jwtVerify } from "npm:jose@5";

const URL_ = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient(URL_, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
const anonClient = () => createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });
const fail = (code: string, status = 400) => out({ error: code }, status);

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const salt = () => hex(crypto.getRandomValues(new Uint8Array(16)).buffer);
async function pbkdf2(secret: string, s: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(s), iterations: 150000 }, k, 256));
}
const normWords = (s: string) =>
  String(s || "").toLocaleLowerCase("tr-TR").replace(/[^\p{L}]+/gu, " ").trim().split(" ").filter(Boolean).join(" ");
const foldWords = (s: string) =>
  normWords(String(s || "").replace(/I/g, "i").replace(/İ/g, "i")).replace(/[çğıöşü]/g, (c) => ({ ç: "c", ğ: "g", ı: "i", ö: "o", ş: "s", ü: "u" } as Record<string, string>)[c]);
const farmKey = (f: string) => String(f).toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();
const FARM_OK = /^[\p{L}\p{N}][\p{L}\p{N} ]{1,18}[\p{L}\p{N}]$/u;
const NICK_OK = /^[\p{L}]{2,14}$/u;
const PII = [/[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i, /(\d[\s.()/-]?){10,}/];
const hasPII = (t: string) => PII.some((r) => r.test(t));
const pwErr = (p: string, farm?: string) =>
  typeof p !== "string" || p.length < 6 ? "sifre_kisa" : p.length > 64 ? "sifre_uzun" : farm && farmKey(p) === farmKey(farm) ? "sifre_ciftlik" : "";
const CODE_AB = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((b) => CODE_AB[b % 32]).join("");

async function accountByFarm(farm: string) {
  const { data } = await admin.from("accounts").select("*").eq("farm_key", farmKey(farm)).maybeSingle();
  return data;
}
async function signIn(id: string, password: string) {
  const { data: u } = await admin.auth.admin.getUserById(id);
  if (!u?.user?.email) return null;
  const { data, error } = await anonClient().auth.signInWithPassword({ email: u.user.email, password });
  return error ? null : data.session;
}
async function locked(a: { locked_until: string | null }) {
  return a.locked_until && new Date(a.locked_until).getTime() > Date.now();
}
async function noteFail(a: { id: string; fails: number }, lockSec: number) {
  const fails = a.fails + 1;
  await admin.from("accounts").update(
    fails >= 5 ? { fails: 0, locked_until: new Date(Date.now() + lockSec * 1000).toISOString() } : { fails },
  ).eq("id", a.id);
}
const session = (s: { access_token: string; refresh_token: string }) => ({ access_token: s.access_token, refresh_token: s.refresh_token });

// ---------- Google ----------
// GOOGLE_CLIENT_IDS: Google Cloud'daki "Web application" istemci kimliği (virgülle birden çok olabilir).
// Ortam değişkeni ne olursa olsun bilinen istemciler her zaman kabul edilir (eski proje + 559014529325 yeni proje).
const GIDS = [...new Set([
  ...(Deno.env.get("GOOGLE_CLIENT_IDS") || "").split(","),
  "559014529325-3v9u2q49nmpu9ptqb6stf6o9fgje1c66.apps.googleusercontent.com",
  "1063989480713-dat7jmjqph03ig295ffghdg8brii752e.apps.googleusercontent.com",
  "1063989480713-h7ta8dg4vissbjvtuebji1pgookd8sdd.apps.googleusercontent.com",
].map((x) => x.trim()).filter(Boolean))];
const GJWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
async function googleSub(tok: unknown): Promise<string | null> {
  try {
    const { payload } = await jwtVerify(String(tok || ""), GJWKS, { issuer: ["https://accounts.google.com", "accounts.google.com"], audience: GIDS });
    return typeof payload.sub === "string" && payload.sub ? payload.sub : null;
  } catch { return null; }
}
// Şifresiz oturum: yönetici bağlantısı üretilir ve hemen burada kullanılır (e-posta gönderilmez).
async function sessionFor(id: string) {
  const { data: u } = await admin.auth.admin.getUserById(id);
  if (!u?.user?.email) return null;
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email: u.user.email });
  const th = data?.properties?.hashed_token;
  if (error || !th) return null;
  const { data: v, error: ve } = await anonClient().auth.verifyOtp({ type: "magiclink", token_hash: th });
  return ve ? null : v.session;
}
async function authUser(req: Request) {
  const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!tok) return null;
  const { data: u } = await admin.auth.getUser(tok);
  return u?.user || null;
}
const linkOf = async (sub: string) => (await admin.from("google_links").select("uid").eq("sub", sub).maybeSingle()).data?.uid as string | undefined;


// ---------- E-posta ----------
// SMTP_USER / SMTP_PASS (Gmail için uygulama şifresi) girilmeden kod gönderilmez.
const SMTP = { host: Deno.env.get("SMTP_HOST") || "smtp.gmail.com", port: +(Deno.env.get("SMTP_PORT") || 465), user: Deno.env.get("SMTP_USER") || "", pass: Deno.env.get("SMTP_PASS") || "" };
const MAIL_ON = !!(SMTP.user && SMTP.pass);
const EMAIL_OK = /^[^\s@"<>()\[\],;:]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/;
const normEmail = (e: unknown) => String(e || "").trim().toLowerCase();
let pepperK: CryptoKey | null = null;
async function hmac(msg: string) {
  if (!pepperK) {
    const { data } = await admin.from("app_secrets").select("v").eq("k", "email_pepper").single();
    pepperK = await crypto.subtle.importKey("raw", enc.encode(data!.v), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  }
  return hex(await crypto.subtle.sign("HMAC", pepperK, enc.encode(msg)));
}
const ekeyOf = (email: string) => hmac("e:" + email);
const emailUid = async (ekey: string) => (await admin.from("email_links").select("uid").eq("ekey", ekey).maybeSingle()).data?.uid as string | undefined;
async function sendMail(to: string, code: string, purpose: string) {
  const nodemailer = (await import("npm:nodemailer@6")).default;
  const tr = nodemailer.createTransport({ host: SMTP.host, port: SMTP.port, secure: SMTP.port === 465, auth: { user: SMTP.user, pass: SMTP.pass } });
  const why = purpose === "kurtar" ? "şifreni yenilemek" : purpose === "kayit" ? "yeni çiftlik kurmak" : "e-postanı çiftliğine bağlamak";
  const text = `Merhaba,\n\nBereket Vadisi'nde ${why} için doğrulama kodun:\n\n${code}\n\nKod 10 dakika geçerli. Bu isteği sen yapmadıysan bu e-postayı yok say; hesabında hiçbir şey değişmez.\n\nBereket Vadisi\nZorkan Studio`;
  await tr.sendMail({ from: Deno.env.get("SMTP_FROM") || `Bereket Vadisi <${SMTP.user}>`, to, subject: `Bereket Vadisi doğrulama kodu: ${code}`, text });
}
// Kodu doğrular; başarıda kodu siler. Hata kodu ya da "" döner.
async function checkCode(ekey: string, purpose: string, code: unknown, uid?: string) {
  const { data: r } = await admin.from("email_codes").select("*").eq("ekey", ekey).maybeSingle();
  if (!r || r.purpose !== purpose || (uid && r.uid !== uid) || new Date(r.exp).getTime() < Date.now() || r.tries >= 5) return "kod_gecersiz";
  if ((await hmac("c:" + ekey + ":" + String(code || "").replace(/\D/g, ""))) !== r.ch) {
    await admin.from("email_codes").update({ tries: r.tries + 1 }).eq("ekey", ekey);
    return r.tries + 1 >= 5 ? "kod_gecersiz" : "kod_yanlis";
  }
  await admin.from("email_codes").delete().eq("ekey", ekey);
  return "";
}

// Hesap açma (kayıt ve Google kaydı ortak). Başarıda kullanıcı kimliği ve arkadaş kodu döner.
async function createAccount(farm: string, nick: { a: string; b: string }, password: string, rs: string, rh: string) {
  const email = crypto.randomUUID() + "@hesap.bereketvadisi.invalid";
  const { data: cu, error: ce } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (ce || !cu.user) return { err: "hesap_acilamadi", st: 500 };
  const id = cu.user.id;
  const { error: ae } = await admin.from("accounts").insert({ id, farm, farm_key: farmKey(farm), rs, rh });
  if (ae) { await admin.auth.admin.deleteUser(id); return ae.code === "23505" ? { err: "ciftlik_alinmis", st: 409 } : { err: "hesap_acilamadi", st: 500 }; }
  let code = newCode();
  for (let i = 0; i < 5; i++) {
    const { error } = await admin.from("players").insert({ id, code, name: nick.a + " " + nick.b, farm, lv: 1 });
    if (!error) break; code = newCode();
  }
  return { id, code };
}
const checkFarmNick = (b: Record<string, any>) => {
  const farm = String(b.farm || "").replace(/\s+/g, " ").trim();
  if (!FARM_OK.test(farm) || hasPII(farm)) return { err: "ciftlik_adi" };
  const nick = b.nick || {};
  if (!NICK_OK.test(nick.a || "") || !NICK_OK.test(nick.b || "")) return { err: "takma_ad" };
  return { farm, nick };
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail("yontem", 405);
  let b: Record<string, any>;
  try { b = await req.json(); } catch { return fail("istek"); }

  try {
    if (b.op === "kayit") {
      const fn_ = checkFarmNick(b); if (fn_.err) return fail(fn_.err);
      const farm = fn_.farm!, nick = fn_.nick!;
      const e = pwErr(b.password, farm); if (e) return fail(e);
      let rs: string, rh: string;
      if (typeof b.words === "string") {
        const w = foldWords(b.words); if (w.split(" ").length < 4) return fail("kelimeler");
        rs = salt(); rh = await pbkdf2(w, rs);
      } else if (/^[0-9a-f]{32}$/.test(b.rs || "") && /^[0-9a-f]{64}$/.test(b.rh || "")) { rs = b.rs; rh = b.rh; } // oyunun eski sürümünden taşınan özet
      else return fail("kelimeler");
      if (await accountByFarm(farm)) return fail("ciftlik_alinmis", 409);
      const r = await createAccount(farm, nick, b.password, rs, rh);
      if (r.err) return fail(r.err, r.st);
      const s = await signIn(r.id!, b.password);
      return s ? out({ ok: true, code: r.code, ...session(s) }) : fail("hesap_acilamadi", 500);
    }

    // Google ile giriş: bağlı çiftlik varsa oturum açar, yoksa {yeni: true} döner (oyun çiftlik adı ister).
    if (b.op === "google") {
      if (!GIDS.length) return fail("google_kapali", 503);
      const sub = await googleSub(b.id_token); if (!sub) return fail("google", 401);
      const uid = await linkOf(sub);
      if (!uid) return out({ ok: true, yeni: true });
      const s = await sessionFor(uid); if (!s) return fail("sunucu", 500);
      const { data: a } = await admin.from("accounts").select("farm").eq("id", uid).maybeSingle();
      return out({ ok: true, farm: a?.farm || "", ...session(s) });
    }

    // Google ile yeni çiftlik. Şifre ve kurtarma kelimesi yok (rastgele, kullanılmaz); giriş Google ile.
    if (b.op === "google_kayit") {
      if (!GIDS.length) return fail("google_kapali", 503);
      const sub = await googleSub(b.id_token); if (!sub) return fail("google", 401);
      if (await linkOf(sub)) return fail("google_bagli", 409);
      const fn_ = checkFarmNick(b); if (fn_.err) return fail(fn_.err);
      if (await accountByFarm(fn_.farm!)) return fail("ciftlik_alinmis", 409);
      const pw = hex(crypto.getRandomValues(new Uint8Array(24)).buffer);
      const r = await createAccount(fn_.farm!, fn_.nick!, pw, salt(), hex(crypto.getRandomValues(new Uint8Array(32)).buffer));
      if (r.err) return fail(r.err, r.st);
      const { error: le } = await admin.from("google_links").insert({ sub, uid: r.id });
      if (le) { await admin.auth.admin.deleteUser(r.id!); return fail("google_bagli", 409); }
      const s = await signIn(r.id!, pw);
      return s ? out({ ok: true, code: r.code, farm: fn_.farm, ...session(s) }) : fail("hesap_acilamadi", 500);
    }

    // Var olan çiftliğe Google hesabı bağlar (oturum gerekir).
    if (b.op === "google_bagla") {
      if (!GIDS.length) return fail("google_kapali", 503);
      const u = await authUser(req); if (!u) return fail("oturum", 401);
      const sub = await googleSub(b.id_token); if (!sub) return fail("google", 401);
      const uid = await linkOf(sub);
      if (uid && uid !== u.id) return fail("google_baska", 409);
      if (!uid) {
        await admin.from("google_links").delete().eq("uid", u.id);
        const { error } = await admin.from("google_links").insert({ sub, uid: u.id });
        if (error) return fail("google_baska", 409);
      }
      return out({ ok: true });
    }

    if (b.op === "google_durum") {
      const u = await authUser(req); if (!u) return fail("oturum", 401);
      const { data } = await admin.from("google_links").select("uid").eq("uid", u.id).maybeSingle();
      return out({ ok: true, linked: !!data, available: GIDS.length > 0 });
    }

    // ---- E-posta ile giriş ----
    if (b.op === "ozellik") return out({ ok: true, google: GIDS.length > 0, eposta: MAIL_ON });

    // Doğrulama kodu gönderir. Adresin bir çiftliğe bağlı olup olmadığı burada söylenmez (kod gelen kişi öğrenir).
    if (b.op === "eposta_kod") {
      if (!MAIL_ON) return fail("eposta_kapali", 503);
      const email = normEmail(b.email);
      if (email.length > 254 || !EMAIL_OK.test(email)) return fail("eposta_adres");
      const purpose = String(b.purpose || "");
      if (!["kayit", "kurtar", "bagla"].includes(purpose)) return fail("istek");
      let uid: string | null = null;
      if (purpose === "bagla") { const u = await authUser(req); if (!u) return fail("oturum", 401); uid = u.id; }
      const ekey = await ekeyOf(email);
      await admin.from("email_codes").delete().lt("exp", new Date(Date.now() - 3600_000).toISOString());
      const { data: old } = await admin.from("email_codes").select("sent_at,hour_start,hour_n").eq("ekey", ekey).maybeSingle();
      const nowMs = Date.now();
      let hour_start = new Date(nowMs).toISOString(), hour_n = 1;
      if (old) {
        if (nowMs - new Date(old.sent_at).getTime() < 60_000) return fail("eposta_bekle", 429);
        if (nowMs - new Date(old.hour_start).getTime() < 3600_000) {
          if (old.hour_n >= 5) return fail("bekle", 429);
          hour_start = old.hour_start; hour_n = old.hour_n + 1;
        }
      }
      const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
      const row = { ekey, purpose, uid, ch: await hmac("c:" + ekey + ":" + code), tries: 0, exp: new Date(nowMs + 600_000).toISOString(), sent_at: new Date(nowMs).toISOString(), hour_start, hour_n };
      const { error } = await admin.from("email_codes").upsert(row);
      if (error) return fail("sunucu", 500);
      try { await sendMail(email, code, purpose); } catch (_e) { await admin.from("email_codes").delete().eq("ekey", ekey); return fail("eposta_gonderilemedi", 502); }
      return out({ ok: true });
    }

    if (b.op === "eposta_giris") {
      const email = normEmail(b.email); if (!EMAIL_OK.test(email)) return fail("eposta_hatali", 401);
      const uid = await emailUid(await ekeyOf(email)); if (!uid) return fail("eposta_hatali", 401);
      const { data: a } = await admin.from("accounts").select("*").eq("id", uid).maybeSingle();
      if (!a) return fail("eposta_hatali", 401);
      if (await locked(a)) return fail("bekle", 429);
      const s = await signIn(a.id, String(b.password || ""));
      if (!s) { await noteFail(a, 30); return fail("eposta_hatali", 401); }
      if (a.fails) await admin.from("accounts").update({ fails: 0 }).eq("id", a.id);
      return out({ ok: true, farm: a.farm, ...session(s) });
    }

    if (b.op === "eposta_kurtar") {
      const ekey = await ekeyOf(normEmail(b.email));
      const ce = await checkCode(ekey, "kurtar", b.code); if (ce) return fail(ce, 401);
      const uid = await emailUid(ekey); if (!uid) return fail("eposta_yok", 404);
      const { data: a } = await admin.from("accounts").select("*").eq("id", uid).maybeSingle();
      if (!a) return fail("eposta_yok", 404);
      const e = pwErr(b.password, a.farm); if (e) return fail(e);
      const { error } = await admin.auth.admin.updateUserById(a.id, { password: b.password });
      if (error) return fail("degistirilemedi", 500);
      await admin.from("accounts").update({ fails: 0, locked_until: null }).eq("id", a.id);
      const s = await signIn(a.id, b.password);
      return s ? out({ ok: true, farm: a.farm, ...session(s) }) : fail("degistirilemedi", 500);
    }

    // Kod önce denetlenmez: çiftlik adı / şifre hatası kodu yakmasın.
    if (b.op === "eposta_kayit") {
      const fn_ = checkFarmNick(b); if (fn_.err) return fail(fn_.err);
      const e = pwErr(b.password, fn_.farm); if (e) return fail(e);
      if (await accountByFarm(fn_.farm!)) return fail("ciftlik_alinmis", 409);
      const ekey = await ekeyOf(normEmail(b.email));
      const ce = await checkCode(ekey, "kayit", b.code); if (ce) return fail(ce, 401);
      if (await emailUid(ekey)) return fail("eposta_bagli", 409);
      const r = await createAccount(fn_.farm!, fn_.nick!, b.password, salt(), hex(crypto.getRandomValues(new Uint8Array(32)).buffer));
      if (r.err) return fail(r.err, r.st);
      const { error: le } = await admin.from("email_links").insert({ ekey, uid: r.id });
      if (le) { await admin.auth.admin.deleteUser(r.id!); return fail("eposta_bagli", 409); }
      const s = await signIn(r.id!, b.password);
      return s ? out({ ok: true, code: r.code, farm: fn_.farm, ...session(s) }) : fail("hesap_acilamadi", 500);
    }

    if (b.op === "eposta_bagla") {
      const u = await authUser(req); if (!u) return fail("oturum", 401);
      const ekey = await ekeyOf(normEmail(b.email));
      const ce = await checkCode(ekey, "bagla", b.code, u.id); if (ce) return fail(ce, 401);
      const other = await emailUid(ekey);
      if (other && other !== u.id) return fail("eposta_baska", 409);
      if (!other) {
        await admin.from("email_links").delete().eq("uid", u.id);
        const { error } = await admin.from("email_links").insert({ ekey, uid: u.id });
        if (error) return fail("eposta_baska", 409);
      }
      return out({ ok: true });
    }

    if (b.op === "eposta_durum") {
      const u = await authUser(req); if (!u) return fail("oturum", 401);
      const { data } = await admin.from("email_links").select("uid").eq("uid", u.id).maybeSingle();
      return out({ ok: true, linked: !!data, available: MAIL_ON });
    }

    if (b.op === "eposta_kaldir") {
      const u = await authUser(req); if (!u) return fail("oturum", 401);
      await admin.from("email_links").delete().eq("uid", u.id);
      return out({ ok: true });
    }

    if (b.op === "giris") {
      const a = await accountByFarm(String(b.farm || ""));
      if (!a) return fail("hatali", 401);
      if (await locked(a)) return fail("bekle", 429);
      const s = await signIn(a.id, String(b.password || ""));
      if (!s) { await noteFail(a, 30); return fail("hatali", 401); }
      if (a.fails) await admin.from("accounts").update({ fails: 0 }).eq("id", a.id);
      return out({ ok: true, farm: a.farm, ...session(s) });
    }

    if (b.op === "kurtar") {
      const a = await accountByFarm(String(b.farm || ""));
      if (!a) return fail("hatali", 401);
      if (await locked(a)) return fail("bekle", 429);
      const e = pwErr(b.password, a.farm); if (e) return fail(e);
      const okW = (await pbkdf2(foldWords(b.words), a.rs)) === a.rh || (await pbkdf2(normWords(b.words), a.rs)) === a.rh; // ikincisi eski özetler için
      if (!okW) { await noteFail(a, 60); return fail("hatali", 401); }
      const { error } = await admin.auth.admin.updateUserById(a.id, { password: b.password });
      if (error) return fail("degistirilemedi", 500);
      await admin.from("accounts").update({ fails: 0, locked_until: null }).eq("id", a.id);
      const s = await signIn(a.id, b.password);
      return s ? out({ ok: true, farm: a.farm, ...session(s) }) : fail("degistirilemedi", 500);
    }

    if (b.op === "sifre") {
      const tok = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
      const { data: u } = await admin.auth.getUser(tok);
      if (!u?.user) return fail("oturum", 401);
      const { data: a } = await admin.from("accounts").select("*").eq("id", u.user.id).maybeSingle();
      if (!a) return fail("oturum", 401);
      if (await locked(a)) return fail("bekle", 429);
      const e = pwErr(b.password, a.farm); if (e) return fail(e);
      // Google ile giren oyuncu eski şifreyi bilmez: bağlı Google hesabıyla doğrulanınca yeni şifre koyabilir.
      const viaGoogle = b.id_token ? (await linkOf((await googleSub(b.id_token)) || "")) === a.id : false;
      if (!viaGoogle && !(await signIn(a.id, String(b.old || "")))) { await noteFail(a, 30); return fail("hatali", 401); }
      const { error } = await admin.auth.admin.updateUserById(a.id, { password: b.password });
      return error ? fail("degistirilemedi", 500) : out({ ok: true });
    }

    // Hesabı ve bütün oyun verisini kalıcı olarak siler (uygulamadan ya da web sayfasından).
    // Tablolar auth.users'a "on delete cascade" ile bağlı: kayıt, çiftlik, forum, pazar, canlandırmalar birlikte gider.
    if (b.op === "sil" && b.id_token) {
      const sub = await googleSub(b.id_token); if (!sub) return fail("google", 401);
      const uid = await linkOf(sub); if (!uid) return fail("google_yok", 404);
      const { error } = await admin.auth.admin.deleteUser(uid);
      return error ? fail("silinemedi", 500) : out({ ok: true });
    }
    if (b.op === "sil") {
      const a = await accountByFarm(String(b.farm || ""));
      if (!a) return fail("hatali", 401);
      if (await locked(a)) return fail("bekle", 429);
      if (!(await signIn(a.id, String(b.password || "")))) { await noteFail(a, 60); return fail("hatali", 401); }
      const { error } = await admin.auth.admin.deleteUser(a.id);
      return error ? fail("silinemedi", 500) : out({ ok: true });
    }

    if (b.op === "ciftlik_bos") {
      return out({ free: !(await accountByFarm(String(b.farm || ""))) });
    }
    return fail("islem");
  } catch (_e) {
    return fail("sunucu", 500);
  }
});
