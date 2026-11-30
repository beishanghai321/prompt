/**
 * 全局中间件：给 /api/* 的响应补上「不索引」与「不缓存」标记。
 * （_headers 文件对 Pages Functions 的响应不生效，因此在这里补。）
 */
export async function onRequest(context) {
  const resp = await context.next();
  const url = new URL(context.request.url);

  if (url.pathname.startsWith("/api/")) {
    const h = new Headers(resp.headers);
    h.set("X-Robots-Tag", "noindex, nofollow");
    if (!h.has("Cache-Control")) h.set("Cache-Control", "no-store");
    return new Response(resp.body, { status: resp.status, statusText: resp.statusText, headers: h });
  }
  return resp;
}
