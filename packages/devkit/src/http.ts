/** 本機伺服器：把 Node 的請求轉成 Worker 的 fetch，靜態檔案先給（和正式站一樣）。 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";

const TYPES: Record<string, string> = { ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8", ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".avif": "image/avif", ".ico": "image/x-icon", ".woff2": "font/woff2", ".ttf": "font/ttf", ".mp3": "audio/mpeg", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".wasm": "application/wasm", ".txt": "text/plain; charset=utf-8", ".map": "application/json" };

export type ServeOptions = {
  port: number;
  fetch: (req: Request) => Promise<Response>;
  /** 靜態檔案的資料夾；match＝哪些網址先找檔案。 */
  assets?: { dir: string; match: (path: string) => boolean };
};
export function assetResponse(dir: string, path: string): Response | null {
  const p = normalize(decodeURIComponent(path)).replace(/^(\.\.[/\\])+/, "");
  const f = join(dir, p);
  if (!f.startsWith(dir) || !existsSync(f) || !statSync(f).isFile()) return null;
  return new Response(Readable.toWeb(createReadStream(f)) as ReadableStream, { headers: { "content-type": TYPES[extname(f)] ?? "application/octet-stream", "content-length": String(statSync(f).size), "cache-control": /-[0-9a-f]{16,}\./.test(f) ? "public, max-age=31536000, immutable" : "no-cache" } });
}
/** 文字類的檔案壓縮再送（正式站也會），量到的下載量和速度才是真的。即時連線的不可以壓。 */
function packed(rq: Request["headers"], res: Response): Response {
  const type = res.headers.get("content-type") ?? "";
  if (!res.body || !/gzip/.test(rq.get("accept-encoding") ?? "") || res.headers.has("content-encoding") || res.status !== 200 || /event-stream/.test(type) || !/javascript|json|css|svg|^text\//.test(type)) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("content-encoding", "gzip");
  return new Response(res.body.pipeThrough(new CompressionStream("gzip") as never), { status: res.status, headers });
}
export function serve(o: ServeOptions): Promise<{ url: string; close(): void }> {
  const server = createServer(async (rq, rs) => {
    try {
      const url = `http://${rq.headers.host ?? `localhost:${o.port}`}${rq.url ?? "/"}`;
      const path = new URL(url).pathname;
      const hit = o.assets?.match(path) && (rq.method === "GET" || rq.method === "HEAD") ? assetResponse(o.assets.dir, path) : null;
      const headers = new Headers();
      for (const [k, v] of Object.entries(rq.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
      const body = rq.method === "GET" || rq.method === "HEAD" ? undefined : (Readable.toWeb(rq) as ReadableStream);
      const res = packed(headers, hit ?? (await o.fetch(new Request(url, { method: rq.method, headers, body, duplex: "half" } as RequestInit))));
      const out: Record<string, string | string[]> = {};
      res.headers.forEach((v, k) => (out[k] = v));
      const cookies = res.headers.getSetCookie();
      if (cookies.length) out["set-cookie"] = cookies;
      rs.writeHead(res.status, out);
      if (!res.body || rq.method === "HEAD") return void rs.end();
      const reader = res.body.getReader();
      rs.on("close", () => void reader.cancel().catch(() => undefined));
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!rs.write(value)) await new Promise((r) => rs.once("drain", r));
      }
      rs.end();
    } catch (e) {
      console.error(e);
      if (!rs.headersSent) rs.writeHead(500, { "content-type": "text/plain; charset=utf-8" });
      rs.end(String(e));
    }
  });
  return new Promise((ok) => server.listen(o.port, () => ok({ url: `http://localhost:${o.port}`, close: () => server.close() })));
}
