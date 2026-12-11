/** 由 Worker 直接提供 Expo Web 靜態檔（SPA）；檔案在部署時打包進來（見 scripts/embed-static.mjs）。 */
/** data＝原始內容（base64）；br＝部署時預先用最高等級 Brotli 壓好的同一份內容（base64，只有程式檔、字型等文字類大檔才有；scripts/embed-static.mjs）。 */
export type StaticFiles = Record<string, { type: string; data: string; br?: string }>;

const decoded = new Map<string, Uint8Array<ArrayBuffer>>();
function bytesOf(files: StaticFiles, path: string, br = false): Uint8Array<ArrayBuffer> {
  const key = br ? `br:${path}` : path;
  let b: Uint8Array<ArrayBuffer> | undefined = decoded.get(key);
  if (!b) {
    const bin = atob(br ? files[path].br! : files[path].data);
    b = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
    decoded.set(key, b);
  }
  return b;
}
/** 這個瀏覽器收不收 Brotli：Cloudflare 會把 accept-encoding 改寫過，使用者瀏覽器真正送的在 request.cf.clientAcceptEncoding。 */
function acceptsBrotli(req: Request): boolean {
  const cf = (req as unknown as { cf?: { clientAcceptEncoding?: unknown } }).cf;
  const ae = typeof cf?.clientAcceptEncoding === "string" ? cf.clientAcceptEncoding : (req.headers.get("accept-encoding") ?? "");
  return /(^|[\s,])br([\s,;]|$)/i.test(ae);
}

export function serveStatic(req: Request, files: StaticFiles): Response {
  const url = new URL(req.url);
  if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: { allow: "GET, HEAD" } });
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    path = url.pathname; // 網址裡有不完整的 %XX（例如被截斷的連結）：不要讓整個網站回 500，照原樣當成 App 路由處理
  }
  if (path.endsWith("/")) path += "index.html";
  if (!files[path]) {
    // 有副檔名的檔案找不到就是 404；其餘是 App 路由，回傳 index.html 由前端處理。
    if (/\.[a-z0-9]+$/i.test(path)) return new Response("Not found", { status: 404 });
    path = "/index.html";
  }
  const body = bytesOf(files, path);
  const headers = new Headers({
    "content-type": files[path].type,
    "cache-control": /^\/(_expo\/static|assets)\//.test(path) ? "public, max-age=31536000, immutable" : "public, max-age=0, must-revalidate",
    "accept-ranges": "bytes",
  });
  // iOS Safari 播放影片需要 Range（206）。
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") ?? "");
  if (range && (range[1] || range[2])) {
    const size = body.byteLength;
    let start = range[1] ? Number(range[1]) : size - Number(range[2]);
    let end = range[1] && range[2] ? Number(range[2]) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end || start >= size) {
      headers.set("content-range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }
    headers.set("content-range", `bytes ${start}-${end}/${size}`);
    headers.set("content-length", String(end - start + 1));
    return new Response(req.method === "HEAD" ? null : body.slice(start, end + 1), { status: 206, headers });
  }
  // 有預先壓好的版本、瀏覽器也收 Brotli：直接送壓好的那一份（杜杜龍 2026-12-12 健康檢查；比 Cloudflare 邊送邊壓小約 22%）。
  // encodeBody: "manual"＝告訴執行環境「內容已經壓好了」，不要再壓一次。分段讀取（Range）一律走上面的原始內容。
  if (files[path].br && acceptsBrotli(req)) {
    const packed = bytesOf(files, path, true);
    headers.set("content-encoding", "br");
    headers.set("vary", "accept-encoding");
    headers.set("content-length", String(packed.byteLength));
    return new Response(req.method === "HEAD" ? null : packed, { status: 200, headers, encodeBody: "manual" } as ResponseInit);
  }
  headers.set("content-length", String(body.byteLength));
  return new Response(req.method === "HEAD" ? null : body, { status: 200, headers });
}
