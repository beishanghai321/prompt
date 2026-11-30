import { aiGuard } from "./session.js";

/**
 * /api/format —— 用 AI 把脚本「规范化成最适合提词的格式」，不改动任何原话。
 *
 * 做的事只有三件：
 *   1) 判断这是单人脚本还是多人脚本（multi=true 才会显示说话人标签）
 *   2) 补上板块标题：环节N：名称（a—b分钟）
 *   3) 每段台词前补【说话人】：多人脚本按原文里已有的人名/身份标注；单人脚本不编造人名
 *
 * 禁止：改写、润色、增删、合并、拆分句子；只能加结构标记与换行。
 *
 * 请求：POST /api/format  { text: "原始脚本", minutes: 45 }
 * 返回：{ ok, mode: "single"|"multi", text, speakers: [...] }
 */
const MAX_IN = 20000;
const RATE = { windowMs: 60_000, max: 8 };
const hits = new Map();

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers }
  });
}
function sameOrigin(request) {
  const o = request.headers.get("Origin");
  if (!o) return true;
  try { return new URL(o).host === new URL(request.url).host; } catch { return false; }
}
function rateLimited(ip) {
  const now = Date.now();
  for (const [k, v] of hits) if (now - v.at > RATE.windowMs) hits.delete(k);
  const cur = hits.get(ip);
  if (!cur || now - cur.at > RATE.windowMs) { hits.set(ip, { at: now, n: 1 }); return false; }
  cur.n++;
  return cur.n > RATE.max;
}

export async function onRequestGet({ env }) {
  return json({ ok: true, endpoint: "/api/format", keyConfigured: !!(env && env.DEEPSEEK_API_KEY) });
}

export async function onRequestPost({ request, env }) {
  const gate = await aiGuard(request, env);
  if (gate.deny) return gate.deny;
  const gateCookie = gate.cookie ? { "Set-Cookie": gate.cookie } : {};

  if (!sameOrigin(request)) return json({ ok: false, error: "forbidden" }, 403);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (rateLimited(ip)) return json({ ok: false, error: "太频繁，请稍后再试" }, 429);

  const key = env && env.DEEPSEEK_API_KEY;
  if (!key) return json({ ok: false, error: "not configured" }, 503);

  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "bad json" }, 400); }
  let text = String((body && body.text) || "").slice(0, MAX_IN).trim();
  if (text.length < 40) return json({ ok: false, error: "too short" }, 400);
  const minutes = Math.max(5, Math.min(180, Number(body && body.minutes) || 45));

  const sys = [
    "你是直播提词器的排版引擎，只做结构规范化，绝对不改动原话。",
    "",
    "【必须遵守】",
    "1. 台词一个字都不能改：不改写、不润色、不增删、不合并、不拆分、不改标点。",
    "2. 你要做的只有三件事：判断单人/多人；补板块标题；给每段台词加说话人标记。",
    "",
    "【输出格式】",
    "第一行：环节1：词条名（0—a分钟）",
    "随后每段台词一行，形如：【说话人】原文台词",
    "板块间连续编号，时间从 0 开始累加到约 " + minutes + " 分钟，写进括号里。",
    "原文里的「中控配合：…」保持原样单独成行，不要加说话人。",
    "",
    "【单人/多人判断】",
    "- 原文有明显两个及以上不同的人在说话（不同姓氏/身份标注）→ multi。",
    "- 原文只有一个人在讲、或只有「时间 | 板块名」这类非人物标注 → single。",
    "- single 时：说话人统一写成【主播】，不要编造具体人名。",
    "",
    "【只输出 JSON】",
    '{"mode":"single|multi","speakers":["主播"],"text":"规范化后的完整脚本"}',
    "text 里用 \\n 换行，不要 Markdown，不要解释。"
  ].join("\n");

  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 25000);
  try {
    const resp = await fetch("https://api.deepseek.com/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      signal: ac.signal,
      body: JSON.stringify({
        model: "deepseek-chat",
        temperature: 0.1,
        max_tokens: 6000,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: sys },
          { role: "user", content: text }
        ]
      })
    });
    clearTimeout(timer);
    if (!resp.ok) return json({ ok: false, error: "upstream " + resp.status }, 502, gateCookie);

    const data = await resp.json();
    const raw = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
    if (!raw) return json({ ok: false, error: "empty" }, 502, gateCookie);

    let parsed;
    try { parsed = JSON.parse(raw); } catch { return json({ ok: false, error: "bad model output" }, 502, gateCookie); }

    const out = String(parsed.text || "").trim();
    if (out.length < 20) return json({ ok: false, error: "empty text" }, 502, gateCookie);

    return json({
      ok: true,
      mode: parsed.mode === "multi" ? "multi" : "single",
      speakers: Array.isArray(parsed.speakers) ? parsed.speakers.slice(0, 8).map(String) : [],
      text: out
    }, 200, gateCookie);
  } catch (e) {
    clearTimeout(timer);
    const msg = String(e && e.name === "AbortError" ? "timeout" : "failed");
    return json({ ok: false, error: msg }, 502, gateCookie);
  }
}
