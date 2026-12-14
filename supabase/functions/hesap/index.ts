// Bereket Vadisi hesap işlemleri: kayıt, giriş, şifre kurtarma, şifre değiştirme, hesap silme.
// Oyuncudan e-posta alınmaz. Supabase Auth'un istediği adres sunucuda rastgele üretilir ve kimseye gösterilmez.
// Kurtarma kelimelerinin yalnızca PBKDF2 özeti saklanır. IP adresi okunmaz, yazılmaz.
import { createClient } from "npm:@supabase/supabase-js@2";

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

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return fail("yontem", 405);
  let b: Record<string, any>;
  try { b = await req.json(); } catch { return fail("istek"); }

  try {
    if (b.op === "kayit") {
      const farm = String(b.farm || "").replace(/\s+/g, " ").trim();
      if (!FARM_OK.test(farm) || hasPII(farm)) return fail("ciftlik_adi");
      const nick = b.nick || {};
      if (!NICK_OK.test(nick.a || "") || !NICK_OK.test(nick.b || "")) return fail("takma_ad");
      const e = pwErr(b.password, farm); if (e) return fail(e);
      let rs: string, rh: string;
      if (typeof b.words === "string") {
        const w = foldWords(b.words); if (w.split(" ").length < 4) return fail("kelimeler");
        rs = salt(); rh = await pbkdf2(w, rs);
      } else if (/^[0-9a-f]{32}$/.test(b.rs || "") && /^[0-9a-f]{64}$/.test(b.rh || "")) { rs = b.rs; rh = b.rh; } // oyunun eski sürümünden taşınan özet
      else return fail("kelimeler");
      if (await accountByFarm(farm)) return fail("ciftlik_alinmis", 409);

      const email = crypto.randomUUID() + "@hesap.bereketvadisi.invalid";
      const { data: cu, error: ce } = await admin.auth.admin.createUser({ email, password: b.password, email_confirm: true });
      if (ce || !cu.user) return fail("hesap_acilamadi", 500);
      const id = cu.user.id;
      const { error: ae } = await admin.from("accounts").insert({ id, farm, farm_key: farmKey(farm), rs, rh });
      if (ae) { await admin.auth.admin.deleteUser(id); return fail(ae.code === "23505" ? "ciftlik_alinmis" : "hesap_acilamadi", ae.code === "23505" ? 409 : 500); }
      let code = newCode();
      for (let i = 0; i < 5; i++) {
        const { error } = await admin.from("players").insert({ id, code, name: nick.a + " " + nick.b, farm, lv: 1 });
        if (!error) break; code = newCode();
      }
      const s = await signIn(id, b.password);
      return s ? out({ ok: true, code, ...session(s) }) : fail("hesap_acilamadi", 500);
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
      if (!(await signIn(a.id, String(b.old || "")))) { await noteFail(a, 30); return fail("hatali", 401); }
      const { error } = await admin.auth.admin.updateUserById(a.id, { password: b.password });
      return error ? fail("degistirilemedi", 500) : out({ ok: true });
    }

    // Hesabı ve bütün oyun verisini kalıcı olarak siler (uygulamadan ya da web sayfasından).
    // Tablolar auth.users'a "on delete cascade" ile bağlı: kayıt, çiftlik, forum, pazar, canlandırmalar birlikte gider.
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
