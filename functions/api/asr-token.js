/**
 * /api/asr-token —— 签发讯飞语音识别的临时连接地址（密钥只在服务端）
 *
 * 支持两种引擎：
 *   rtasr —— 实时语音转写（推荐，边听边出中间结果，适合直播跟读）
 *   iat   —— 语音听写（流式版，按句返回）
 *
 * 环境变量：XFYUN_APPID / XFYUN_API_KEY / XFYUN_API_SECRET
 *   - rtasr 只用 APPID + APIKey
 *   - iat   需要 APPID + APIKey + APISecret（HMAC-SHA256）
 */
import { json, sameOrigin, readCookie, verifyToken, secretOf } from "./login.js";

/* ---------- 极简 MD5（WebCrypto 不支持 MD5，讯飞 RTASR 签名要用） ---------- */
function md5(str) {
  str = unescape(encodeURIComponent(String(str)));   // 按 UTF-8 字节处理，避免中文出错
  function add32(a, b) { return (a + b) & 0xffffffff; }
  function cmn(q, a, b, x, s, t) { a = add32(add32(a, q), add32(x, t)); return add32((a << s) | (a >>> (32 - s)), b); }
  function ff(a, b, c, d, x, s, t) { return cmn((b & c) | (~b & d), a, b, x, s, t); }
  function gg(a, b, c, d, x, s, t) { return cmn((b & d) | (c & ~d), a, b, x, s, t); }
  function hh(a, b, c, d, x, s, t) { return cmn(b ^ c ^ d, a, b, x, s, t); }
  function ii(a, b, c, d, x, s, t) { return cmn(c ^ (b | ~d), a, b, x, s, t); }
  function md5cycle(x, k) {
    let a = x[0], b = x[1], c = x[2], d = x[3];
    a = ff(a, b, c, d, k[0], 7, -680876936); d = ff(d, a, b, c, k[1], 12, -389564586);
    c = ff(c, d, a, b, k[2], 17, 606105819); b = ff(b, c, d, a, k[3], 22, -1044525330);
    a = ff(a, b, c, d, k[4], 7, -176418897); d = ff(d, a, b, c, k[5], 12, 1200080426);
    c = ff(c, d, a, b, k[6], 17, -1473231341); b = ff(b, c, d, a, k[7], 22, -45705983);
    a = ff(a, b, c, d, k[8], 7, 1770035416); d = ff(d, a, b, c, k[9], 12, -1958414417);
    c = ff(c, d, a, b, k[10], 17, -42063); b = ff(b, c, d, a, k[11], 22, -1990404162);
    a = ff(a, b, c, d, k[12], 7, 1804603682); d = ff(d, a, b, c, k[13], 12, -40341101);
    c = ff(c, d, a, b, k[14], 17, -1502002290); b = ff(b, c, d, a, k[15], 22, 1236535329);
    a = gg(a, b, c, d, k[1], 5, -165796510); d = gg(d, a, b, c, k[6], 9, -1069501632);
    c = gg(c, d, a, b, k[11], 14, 643717713); b = gg(b, c, d, a, k[0], 20, -373897302);
    a = gg(a, b, c, d, k[5], 5, -701558691); d = gg(d, a, b, c, k[10], 9, 38016083);
    c = gg(c, d, a, b, k[15], 14, -660478335); b = gg(b, c, d, a, k[4], 20, -405537848);
    a = gg(a, b, c, d, k[9], 5, 568446438); d = gg(d, a, b, c, k[14], 9, -1019803690);
    c = gg(c, d, a, b, k[3], 14, -187363961); b = gg(b, c, d, a, k[8], 20, 1163531501);
    a = gg(a, b, c, d, k[13], 5, -1444681467); d = gg(d, a, b, c, k[2], 9, -51403784);
    c = gg(c, d, a, b, k[7], 14, 1735328473); b = gg(b, c, d, a, k[12], 20, -1926607734);
    a = hh(a, b, c, d, k[5], 4, -378558); d = hh(d, a, b, c, k[8], 11, -2022574463);
    c = hh(c, d, a, b, k[11], 16, 1839030562); b = hh(b, c, d, a, k[14], 23, -35309556);
    a = hh(a, b, c, d, k[1], 4, -1530992060); d = hh(d, a, b, c, k[4], 11, 1272893353);
    c = hh(c, d, a, b, k[7], 16, -155497632); b = hh(b, c, d, a, k[10], 23, -1094730640);
    a = hh(a, b, c, d, k[13], 4, 681279174); d = hh(d, a, b, c, k[0], 11, -358537222);
    c = hh(c, d, a, b, k[3], 16, -722521979); b = hh(b, c, d, a, k[6], 23, 76029189);
    a = hh(a, b, c, d, k[9], 4, -640364487); d = hh(d, a, b, c, k[12], 11, -421815835);
    c = hh(c, d, a, b, k[15], 16, 530742520); b = hh(b, c, d, a, k[2], 23, -995338651);
    a = ii(a, b, c, d, k[0], 6, -198630844); d = ii(d, a, b, c, k[7], 10, 1126891415);
    c = ii(c, d, a, b, k[14], 15, -1416354905); b = ii(b, c, d, a, k[5], 21, -57434055);
    a = ii(a, b, c, d, k[12], 6, 1700485571); d = ii(d, a, b, c, k[3], 10, -1894986606);
    c = ii(c, d, a, b, k[10], 15, -1051523); b = ii(b, c, d, a, k[1], 21, -2054922799);
    a = ii(a, b, c, d, k[8], 6, 1873313359); d = ii(d, a, b, c, k[15], 10, -30611744);
    c = ii(c, d, a, b, k[6], 15, -1560198380); b = ii(b, c, d, a, k[13], 21, 1309151649);
    a = ii(a, b, c, d, k[4], 6, -145523070); d = ii(d, a, b, c, k[11], 10, -1120210379);
    c = ii(c, d, a, b, k[2], 15, 718787259); b = ii(b, c, d, a, k[9], 21, -343485551);
    x[0] = add32(a, x[0]); x[1] = add32(b, x[1]); x[2] = add32(c, x[2]); x[3] = add32(d, x[3]);
  }
  function md5blk(s) {
    const md5blks = [];
    for (let i = 0; i < 64; i += 4) {
      md5blks[i >> 2] = s.charCodeAt(i) + (s.charCodeAt(i + 1) << 8) + (s.charCodeAt(i + 2) << 16) + (s.charCodeAt(i + 3) << 24);
    }
    return md5blks;
  }
  let n = str.length, state = [1732584193, -271733879, -1732584194, 271733878], i;
  for (i = 64; i <= n; i += 64) md5cycle(state, md5blk(str.substring(i - 64, i)));
  str = str.substring(i - 64);
  const tail = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (i = 0; i < str.length; i++) tail[i >> 2] |= str.charCodeAt(i) << ((i % 4) << 3);
  tail[i >> 2] |= 0x80 << ((i % 4) << 3);
  if (i > 55) { md5cycle(state, tail); for (i = 0; i < 16; i++) tail[i] = 0; }
  tail[14] = n * 8;
  md5cycle(state, tail);
  const hex = "0123456789abcdef";
  let out = "";
  for (let j = 0; j < 4; j++) {
    for (let k = 0; k < 4; k++) {
      const b = (state[j] >> (k * 8)) & 0xff;
      out += hex[(b >> 4) & 0x0f] + hex[b & 0x0f];
    }
  }
  return out;
}

async function hmacSha1Base64(keyStr, msg) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(keyStr), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(msg));
  const bytes = new Uint8Array(sig);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

async function hmacSha256Base64(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  const bytes = new Uint8Array(sig);
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

/* ---------- 实时语音转写 · 大模型版（office-api-ast-dx.iflyaisol.com） ---------- */
function utcStr(d) {
  const p = (n) => String(n).padStart(2, "0");
  // 固定 +0800 时区，格式 2025-09-04T15:38:07+0800
  const t = new Date(d.getTime() + 8 * 3600 * 1000);
  return `${t.getUTCFullYear()}-${p(t.getUTCMonth() + 1)}-${p(t.getUTCDate())}T${p(t.getUTCHours())}:${p(t.getUTCMinutes())}:${p(t.getUTCSeconds())}+0800`;
}

async function signLlmUrl(env, opts) {
  const accessKeyId = env.XFYUN_API_KEY;
  const accessKeySecret = env.XFYUN_API_SECRET;
  const appId = env.XFYUN_APPID;
  const uuid = (opts && opts.uuid) || crypto.randomUUID();
  const params = {
    accessKeyId,
    appId,
    uuid,
    utc: utcStr(new Date()),
    audio_encode: "pcm_s16le",
    lang: (opts && opts.lang) || "autodialect",
    samplerate: "16000"
  };
  const base = Object.keys(params).sort()
    .map(k => `${encodeURIComponent(k)}=${encodeURIComponent(params[k])}`)
    .join("&");
  const sig = await hmacSha1Base64(accessKeySecret, base);
  const query = base + `&signature=${encodeURIComponent(sig)}`;
  return {
    url: `wss://office-api-ast-dx.iflyaisol.com/ast/communicate/v1?${query}`,
    uuid, appId
  };
}
export async function onRequestGet({ env }) {
  return json({
    ok: true,
    endpoint: "/api/asr-token",
    configured: !!(env && env.XFYUN_APPID && env.XFYUN_API_KEY && env.XFYUN_API_SECRET),
    engines: ["rtasr-llm", "rtasr", "iat"]
  });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);

  const token = readCookie(request, "tyc_sess");
  const session = token && env.ARVEA_PASS ? await verifyToken(token, secretOf(env)) : null;
  if (!session) return json({ ok: false, error: "请先登录" }, 401);

  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  const engine = ["iat", "rtasr"].includes(body && body.engine) ? body.engine : "rtasr-llm";

  const appid = env.XFYUN_APPID, apiKey = env.XFYUN_API_KEY, apiSecret = env.XFYUN_API_SECRET;
  if (!appid || !apiKey) return json({ ok: false, configured: false, error: "云端识别未配置" }, 503);

  if (engine === "rtasr-llm") {
    if (!apiKey || !apiSecret) return json({ ok: false, configured: false, error: "大模型版需要 APIKey + APISecret" }, 503);
    const r = await signLlmUrl(env, { lang: (body && body.lang) || "autodialect" });
    return json({ ok: true, engine, appid: r.appId, uuid: r.uuid, url: r.url, expiresIn: 300 }, 200, { "Cache-Control": "no-store" });
  }

  if (engine === "rtasr") {
    const ts = String(Math.floor(Date.now() / 1000));
    const variant = String((body && body.variant) || "a");
    let signa;
    if (variant === "b"){
      // 变体 B：直接对 appid+ts 做 HMAC（不做 MD5）
      signa = await hmacSha1Base64(apiKey, appid + ts);
    } else if (variant === "c"){
      // 变体 C：以 MD5 作 key、apiKey 作消息
      signa = await hmacSha1Base64(md5(appid + ts), apiKey);
    } else if (variant === "d"){
      // 变体 D：用 APISecret 当 key
      signa = await hmacSha1Base64(apiSecret || apiKey, md5(appid + ts));
    } else if (variant === "e"){
      // 变体 E：APISecret + 不做 MD5
      signa = await hmacSha1Base64(apiSecret || apiKey, appid + ts);
    } else {
      // 变体 A（默认，官方 Java demo 顺序）
      signa = await hmacSha1Base64(apiKey, md5(appid + ts));
    }
    const url = `wss://rtasr.xfyun.cn/v1/ws?appid=${encodeURIComponent(appid)}&ts=${ts}&signa=${encodeURIComponent(signa)}`;
    return json({ ok: true, engine, appid, url, expiresIn: 300 }, 200, { "Cache-Control": "no-store" });
  }

  if (!apiSecret) return json({ ok: false, configured: false, error: "听写引擎缺少 APISecret" }, 503);
  const HOST = "iat-api.xfyun.cn", PATH = "/v2/iat";
  const date = new Date().toUTCString();
  const origin = `host: ${HOST}\ndate: ${date}\nGET ${PATH} HTTP/1.1`;
  const sha = await hmacSha256Base64(apiSecret, origin);
  const authorization = btoa(`api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${sha}"`);
  const url = `wss://${HOST}${PATH}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${encodeURIComponent(HOST)}`;
  return json({ ok: true, engine, appid, url, expiresIn: 300 }, 200, { "Cache-Control": "no-store" });
}
