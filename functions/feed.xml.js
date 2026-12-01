/**
 * /feed.xml —— RSS 2.0 订阅源
 * Google 把 RSS/Atom 也当作 sitemap 支持，可作为 /sitemap.xml 抓取异常时的备选提交地址。
 */
const ITEMS = [
  ["/contact", "联系我们 · Arvea 直播提词工作台", "产品咨询、预约演示、企业采购与定制。邮箱 saler@arvea.cn。"],
  ["/about", "Arvea 直播提词工作台是什么", "功能、适用场景与常见问题：把 Word 脚本变成中控提词屏。"],
  ["/guide", "直播提词使用说明", "脚本格式、AI 智能整理、语音跟读、常见问题。"],
  ["/script-template", "直播脚本模板：五段式", "暖场 / 痛点 / 产品 / 答疑 / 收尾，含可复制样例。"],
  ["/control-room", "中控提词怎么做", "分工、时机与 12 个常见失误。"],
  ["/two-host", "双人直播怎么分工", "主播、助播、中控的话术衔接。"],
  ["/ai-vs-teleprompter", "AI 提词和传统提词器的区别", "六个维度对比与能力边界。"],
  ["/how-to-choose", "直播提词器怎么选", "5 个维度与避坑清单。"],
  ["/docx-format", "docx 脚本格式规范", "三条硬规则与最小可用模板。"],
  ["/compliance", "保健品直播合规话术红线", "哪些话不能说、怎么改，附自查清单。"],
  ["/troubleshooting", "直播提词故障排查", "跟读不准、脚本解析失败、卡顿的处理步骤。"]
];

export async function onRequestGet() {
  const host = "https://prompt.arvea.cn";
  const date = new Date().toUTCString();
  const items = ITEMS.map(([path, title, desc]) => `    <item>
      <title>${escapeXml(title)}</title>
      <link>${host}${path}</link>
      <guid isPermaLink="true">${host}${path}</guid>
      <description>${escapeXml(desc)}</description>
      <pubDate>${date}</pubDate>
    </item>`).join("\n");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Arvea 直播提词工作台</title>
    <link>${host}/</link>
    <description>把 Word 直播脚本整理成中控提词屏：板块计时、逐句分行、说话人与中控动作对齐。</description>
    <language>zh-CN</language>
    <lastBuildDate>${date}</lastBuildDate>
${items}
  </channel>
</rss>
`;

  return new Response(xml, {
    status: 200,
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300"
    }
  });
}

function escapeXml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
