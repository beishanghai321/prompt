/**
 * /sitemap.txt —— 纯文本站点地图（Google 支持 text 格式）
 * 用途：当 /sitemap.xml 在某些环境下被判「无法抓取」时，可以换这个地址提交。
 */
const PAGES = [
  "/", "/contact", "/about", "/guide",
  "/script-template", "/control-room", "/two-host",
  "/ai-vs-teleprompter", "/how-to-choose", "/docx-format",
  "/compliance", "/troubleshooting"
];

export async function onRequestGet() {
  const body = PAGES.map(p => "https://prompt.arvea.cn" + p).join("\n") + "\n";
  return new Response(body, {
    status: 200,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=300"
    }
  });
}
