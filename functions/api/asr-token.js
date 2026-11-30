/**
 * /api/asr-token —— 签发讯飞实时语音识别（IAT）的临时签名 URL
 *
 * 混合策略里的“云端流式”引擎：浏览器直连讯飞 WebSocket，密钥只在服务端。
 * 环境变量（Cloudflare → 变量和机密）：
 *   XFYUN_APPID / XFYUN_API_KEY / XFYUN_API_SECRET
 *
 * 未配置时返回 503 { configured:false }，前端自动降级到浏览器识别或本地模型。
 */
import { json, sameOrigin, readCookie, verifyToken, secretOf } from "./login.js";

const HOST = "iat-api.xfyun.cn";
const PATH = "/v2/iat";

async function hmacSha256Base64(secret, text) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(text));
  let s = "";
  const bytes = new Uint8Array(sig);
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s);
}

function rfc1123(date) {
  return date.toUTCString();
}

export async function onRequestGet({ request, env }) {
  return json({
    ok: true,
    endpoint: "/api/asr-token",
    configured: !!(env && env.XFYUN_APPID && env.XFYUN_API_KEY && env.XFYUN_API_SECRET),
    engine: "xfyun-iat"
  });
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);

  // 仅登录用户可拿签名（避免被刷额度）
  const token = readCookie(request, "tyc_sess");
  const session = token && env.ARVEA_PASS ? await verifyToken(token, secretOf(env)) : null;
  if (!session) return json({ ok: false, error: "请先登录" }, 401);

  const appid = env.XFYUN_APPID, apiKey = env.XFYUN_API_KEY, apiSecret = env.XFYUN_API_SECRET;
  if (!appid || !apiKey || !apiSecret) {
    return json({ ok: false, configured: false, error: "云端识别未配置" }, 503);
  }

  const date = rfc1123(new Date());
  const origin = `host: ${HOST}\ndate: ${date}\nGET ${PATH} HTTP/1.1`;
  const sha = await hmacSha256Base64(apiSecret, origin);
  const authOrigin = `api_key="${apiKey}", algorithm="hmac-sha256", headers="host date request-line", signature="${sha}"`;
  const authorization = btoa(authOrigin);

  const url = `wss://${HOST}${PATH}?authorization=${encodeURIComponent(authorization)}&date=${encodeURIComponent(date)}&host=${encodeURIComponent(HOST)}`;

  return json({
    ok: true,
    engine: "xfyun-iat",
    appid,
    url,
    // 讯飞要求 5 分钟内使用，这里给一个保守的可用时间
    expiresIn: 300
  }, 200, { "Cache-Control": "no-store" });
}
