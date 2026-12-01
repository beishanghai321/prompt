/**
 * /sitemap.xml —— 由 Function 兜底返回站点地图
 *
 * 为什么要这一层：
 * Cloudflare Pages 的静态资源在某些情况下会回落到 HTML（例如 404 fallback），
 * Google 抓到 HTML 就会判定「无法抓取」。这个 Function 优先于静态资源，
 * 直接从 assets 取原始 XML 并强制正确的 Content-Type，避免任何回落。
 *
 * 内容仍以仓库里的 sitemap.xml 为唯一来源（这里不复制内容，只做透传）。
 */
export async function onRequestGet(context) {
  const { request, env } = context;
  try {
    const assetUrl = new URL("/sitemap.xml", request.url);
    const resp = await env.ASSETS.fetch(new Request(assetUrl, { headers: { "Accept": "application/xml" } }));
    const body = await resp.text();

    // 静态资源异常（拿到 HTML 或空）时，用内置最小版本兜底
    const looksXml = /^\s*<\?xml/i.test(body) || /^\s*<urlset/i.test(body);
    if (!looksXml || body.length < 80) {
      return new Response(fallbackXml(), {
        status: 200,
        headers: {
          "Content-Type": "application/xml; charset=utf-8",
          "Cache-Control": "public, max-age=300"
        }
      });
    }

    return new Response(body, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=300",
        "X-Content-Type-Options": "nosniff"
      }
    });
  } catch (_) {
    return new Response(fallbackXml(), {
      status: 200,
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=300" }
    });
  }
}

function fallbackXml() {
  const today = new Date().toISOString().slice(0, 10);
  const urls = [
    ["/", "1.0", "weekly"],
    ["/contact", "0.7", "monthly"],
    ["/about", "0.9", "monthly"],
    ["/guide", "0.8", "monthly"],
    ["/script-template", "0.8", "monthly"],
    ["/control-room", "0.8", "monthly"],
    ["/two-host", "0.7", "monthly"],
    ["/ai-vs-teleprompter", "0.7", "monthly"],
    ["/how-to-choose", "0.7", "monthly"],
    ["/docx-format", "0.7", "monthly"],
    ["/compliance", "0.8", "monthly"],
    ["/troubleshooting", "0.8", "monthly"]
  ];
  const rows = urls.map(([u, p, c]) =>
    `  <url><loc>https://prompt.arvea.cn${u}</loc><lastmod>${today}</lastmod><changefreq>${c}</changefreq><priority>${p}</priority></url>`
  ).join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rows}\n</urlset>\n`;
}
