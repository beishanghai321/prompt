/**
 * 全局中间件：
 * 1) /api/* 补上「不索引 / 不缓存」；
 * 2) 站点验证文件：/google<hash>.html 直接以 200 返回标准内容。
 *
 * 为什么需要 2)：Cloudflare Pages 会把 *.html 规范化成无扩展名路径（308），
 * 而 Google Search Console 的「HTML 文件」验证要求该 URL 直接返回 200。
 * 验证文件的内容是固定的（meta 里就是文件名中的 token），所以这里按文件名生成即可，
 * 既不用真的上传文件，也不会被 308 拦掉。
 */
export async function onRequest(context) {
  const url = new URL(context.request.url);
  const path = url.pathname;

  // Google Search Console 文件验证：/google<token>.html
  const m = path.match(/^\/google([0-9a-zA-Z_-]{6,})\.html$/);
  if (m) {
    const token = m[1];
    const body = `<!DOCTYPE html>
<html>
<head>
<meta name="google-site-verification" content="${token}" />
<meta charset="utf-8" />
<title>google-site-verification=${token}</title>
</head>
<body>google-site-verification: google${token}.html</body>
</html>`;
    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Robots-Tag": "noindex"
      }
    });
  }

  // Bing / 其它平台常见的验证文件：/BingSiteAuth.xml
  if (path === "/BingSiteAuth.xml") {
    const code = (context.env && context.env.BING_VERIFY) || "";
    if (code) {
      return new Response(`<?xml version="1.0"?>\n<users>\n\t<user>${code}</user>\n</users>\n`, {
        status: 200,
        headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" }
      });
    }
  }

  const resp = await context.next();

  if (url.pathname.startsWith("/api/")) {
    const h = new Headers(resp.headers);
    h.set("X-Robots-Tag", "noindex, nofollow");
    if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store");
    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
  }
  return resp;
}
