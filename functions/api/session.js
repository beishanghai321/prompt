/**
 * /api/session —— 查询当前浏览器是否已登录，并给出身份与访客剩余 AI 次数
 * 返回：{ ok:true, authed:boolean, role:"owner"|"guest"|null, aiLeft:number }
 *
 * 同时导出：
 *  - currentSession(request, env)
 *  - requireAuth(request, env)        未登录 → 401
 *  - aiGuard(request, env)            AI 接口守卫：访客只能成功调用一次（服务端记账，刷新无效）
 */
import { verifyToken, readCookie, secretOf, json, sameOrigin, sign } from "./login.js";

const GUEST_COOKIE_TTL = 60 * 60 * 24 * 30;

/* ---------- 访客 AI 配额（按 IP + 设备指纹双记账，无痕窗口绕不过） ---------- */
const GUEST_AI_DAILY = 2;              // 每个 IP 每天可用次数（可用环境变量覆盖）
const GUEST_AI_COOLDOWN = 60 * 1000;   // 两次使用之间的最小间隔
const LEASE = 120 * 1000;              // 一次「AI 智能整理」含多次调用，2 分钟租期

function dayIndex(){ return Math.floor(Date.now() / 86400000); }

function limitOf(env){
  const n = Number(env && env.GUEST_AI_DAILY);
  return Number.isFinite(n) && n > 0 ? Math.min(20, Math.floor(n)) : GUEST_AI_DAILY;
}

/** 设备指纹：即使 IP 变化（手机热点 / CGNAT），同一台设备的无痕窗口也算同一个人 */
async function fingerprint(request){
  const ua = request.headers.get("User-Agent") || "";
  const lang = request.headers.get("Accept-Language") || "";
  const plat = request.headers.get("Sec-CH-UA-Platform") || "";
  const raw = [ua, lang, plat].join("|");
  try{
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return [...new Uint8Array(buf)].slice(0, 8).map(b => b.toString(16).padStart(2, "0")).join("");
  }catch(_){
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++){ h ^= raw.charCodeAt(i); h = Math.imul(h, 16777619); }
    return (h >>> 0).toString(16);
  }
}

async function readQuota(kv, key){
  try{
    const raw = await kv.get(key);
    if (!raw) return { n: 0, d: dayIndex(), t: 0 };
    const o = JSON.parse(raw);
    if (!o || o.d !== dayIndex()) return { n: 0, d: dayIndex(), t: 0 };   // 跨天重置
    return { n: Number(o.n) || 0, d: o.d, t: Number(o.t) || 0 };
  }catch(_){ return { n: 0, d: dayIndex(), t: 0 }; }
}

async function writeQuota(kv, key, q){
  try{ await kv.put(key, JSON.stringify(q), { expirationTtl: 2 * 86400 }); }catch(_){}
}

export async function onRequestGet({ request, env }) {
  const data = await currentSession(request, env);
  if (!data) return json({ ok: true, authed: false, role: null, aiLeft: 0, kv: !!(env && env.GUEST_KV) });
  return json({
    ok: true,
    authed: true,
    role: data.role || "owner",
    aiLeft: (data.role === "guest") ? (await guestLeft(env, request, data)) : 999,
    kv: !!(env && env.GUEST_KV)
  });
}

/** Cloudflare Turnstile 人机验证：未配置 secret 时自动跳过 */
async function verifyTurnstile(request, env){
  const secret = env && env.TURNSTILE_SECRET;
  if (!secret) return { ok: true, skipped: true };
  const token = request.headers.get("X-Turnstile-Token") || "";
  if (!token) return { ok: false, error: "需要先完成人机验证" };
  try{
    const form = new FormData();
    form.append("secret", secret);
    form.append("response", token);
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) form.append("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
    const d = await r.json().catch(() => ({}));
    if (d && d.success) return { ok: true };
    return { ok: false, error: "人机验证未通过，请重试" };
  }catch(_){
    return { ok: false, error: "人机验证服务暂时不可用，请稍后重试" };
  }
}
async function guestLeft(env, request, data){
  const kv = env && env.GUEST_KV;
  const limit = limitOf(env);
  if (!kv) return data.aiUsed ? 0 : 1;
  try{
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const fp = await fingerprint(request);
    const qIp = await readQuota(kv, "ai:q:ip:" + ip);
    const qFp = await readQuota(kv, "ai:q:fp:" + fp);
    const used = Math.max(qIp.n, qFp.n);
    return Math.max(0, limit - used);
  }catch(_){ return 0; }
}

async function kvUsed(env, request, data){
  const kv = env && env.GUEST_KV;
  if (!kv) return false;
  try{
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const fp = await fingerprint(request);
    const qIp = await readQuota(kv, "ai:q:ip:" + ip);
    const qFp = await readQuota(kv, "ai:q:fp:" + fp);
    return qIp.n >= limitOf(env) || qFp.n >= limitOf(env);
  }catch(_){ return false; }
}

/** 校验会话；有效返回 payload，否则 null */
export async function currentSession(request, env) {
  if (!env || !env.ARVEA_PASS) return null;
  const token = readCookie(request, "tyc_sess");
  if (!token) return null;
  return await verifyToken(token, secretOf(env));
}

/** 基础守卫：未登录返回 401 响应，已登录返回 null */
export async function requireAuth(request, env) {
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);
  const data = await currentSession(request, env);
  if (!data) return json({ ok: false, error: "请先登录" }, 401);
  return null;
}

/**
 * AI 守卫：
 *  - 未登录 → { deny: 401 }
 *  - 房主   → {}                  不限次数
 *  - 访客   → 第一次放行并立刻把 aiUsed=true 写回签名 Cookie（{ cookie } 需要附到响应里）
 *             之后一律 { deny: 403 }
 */
export async function aiGuard(request, env) {
  if (!sameOrigin(request)) return { deny: json({ ok: false, error: "forbidden" }, 403) };
  const data = await currentSession(request, env);
  if (!data) return { deny: json({ ok: false, error: "请先登录" }, 401) };

  if (data.role !== "guest") return {};          // 站主不限次数

  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const fp = await fingerprint(request);
  const kv = env && env.GUEST_KV;
  const limit = limitOf(env);

  // 没有 KV 时退回 Cookie 记账（只能防刷新，防不住无痕，这是降级路径）
  if (!kv){
    if (data.aiUsed && !(data.leaseUntil && now < data.leaseUntil)){
      return { deny: json({ ok: false, error: "访客的 AI 智能整理已用完，登录后可不限次数" }, 403) };
    }
    const token0 = await sign({ ...data, aiUsed: true, leaseUntil: now + LEASE, exp: data.exp }, secretOf(env));
    return { cookie: `tyc_sess=${token0}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${GUEST_COOKIE_TTL}` };
  }

  const keyIp = "ai:q:ip:" + ip;
  const keyFp = "ai:q:fp:" + fp;
  const [qIp, qFp] = [await readQuota(kv, keyIp), await readQuota(kv, keyFp)];

  // 同一次「AI 智能整理」的后续调用：租期内直接放行，不重复计数、不再验证
  if (data.aiUsed && data.leaseUntil && now < data.leaseUntil) return {};

  // 新一轮使用：先过人机验证（未配置 TURNSTILE_SECRET 时自动跳过）
  const ts = await verifyTurnstile(request, env);
  if (!ts.ok) return { deny: json({ ok: false, error: ts.error, needTurnstile: true }, 403) };

  // 额度判定：IP 或指纹任一超标就拦（换无痕、清 Cookie、换 IP 都绕不过两条同时满足）
  const blockedIp = qIp.n >= limit;
  const blockedFp = qFp.n >= limit;
  if (blockedIp || blockedFp){
    const which = blockedIp && blockedFp ? "这台设备和网络" : (blockedIp ? "这个网络" : "这台设备");
    return { deny: json({
      ok: false,
      error: `访客体验次数已用完（${which}今日已用 ${Math.max(qIp.n, qFp.n)}/${limit} 次），登录后可不限次数`,
      aiLeft: 0
    }, 403) };
  }

  // 冷却：两次之间至少间隔 60 秒，防止脚本连续刷
  const lastUse = Math.max(qIp.t, qFp.t);
  if (lastUse && now - lastUse < GUEST_AI_COOLDOWN){
    const wait = Math.ceil((GUEST_AI_COOLDOWN - (now - lastUse)) / 1000);
    return { deny: json({ ok: false, error: `操作太快了，请 ${wait} 秒后再试`, aiLeft: limit - qIp.n }, 429) };
  }

  // 放行并记账
  const nextIp = { n: qIp.n + 1, d: qIp.d, t: now };
  const nextFp = { n: qFp.n + 1, d: qFp.d, t: now };
  await writeQuota(kv, keyIp, nextIp);
  await writeQuota(kv, keyFp, nextFp);

  const token = await sign({ ...data, aiUsed: true, leaseUntil: now + LEASE, exp: data.exp }, secretOf(env));
  return {
    cookie: `tyc_sess=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${GUEST_COOKIE_TTL}`,
    aiLeft: Math.max(0, limit - nextIp.n)
  };
}
