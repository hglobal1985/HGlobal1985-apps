/** 本機伺服器：把 Node 的請求轉成 Worker 的 fetch，靜態檔案先給（和正式站一樣）。 */
import { createReadStream, existsSync, statSync } from "node:fs";
import { type IncomingMessage, createServer } from "node:http";
import { createRequire } from "node:module";
import { extname, join, normalize } from "node:path";
import { type Duplex, Readable } from "node:stream";
import { constants, createGzip } from "node:zlib";
import type { FakeSocket } from "./rooms.ts";

/** ws 沒有附型別：只寫這裡用到的幾個。 */
type Socket = {
  send(data: unknown): void;
  close(code?: number, reason?: string): void;
  on(type: "message", fn: (data: Buffer) => void): void;
  on(type: "close", fn: (code: number, reason: Buffer) => void): void;
  on(type: "error", fn: () => void): void;
};
type Server = { handleUpgrade(rq: IncomingMessage, socket: Duplex, head: Buffer, done: (ws: Socket) => void): void };
const { WebSocketServer } = createRequire(import.meta.url)("ws") as { WebSocketServer: new (o: { noServer: true }) => Server };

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
  // 看簡報、Word 的程式由隔離的小框載入，要允許跨來源（正式站在 apps/learn/src/shell/stored.ts）。
  const far: Record<string, string> = p.replace(/\\/g, "/").startsWith("/office/") ? { "access-control-allow-origin": "*" } : {};
  return new Response(Readable.toWeb(createReadStream(f)) as ReadableStream, { headers: { ...far, "content-type": TYPES[extname(f)] ?? "application/octet-stream", "content-length": String(statSync(f).size), "cache-control": /-[0-9a-f]{16,}\./.test(f) ? "public, max-age=31536000, immutable" : "no-cache" } });
}
/** 文字類的檔案壓縮再送（正式站也會），量到的下載量和速度才是真的。即時連線的不可以壓。 */
function packed(rq: Request["headers"], res: Response): Response {
  const type = res.headers.get("content-type") ?? "";
  if (!res.body || !/gzip/.test(rq.get("accept-encoding") ?? "") || res.headers.has("content-encoding") || res.status !== 200 || /event-stream/.test(type) || !/javascript|json|css|svg|^text\//.test(type)) return res;
  const headers = new Headers(res.headers);
  headers.delete("content-length");
  headers.set("content-encoding", "gzip");
  // 來一塊就送一塊（正式站也是）：網頁的前半不可以等後半。
  const zip = createGzip({ flush: constants.Z_SYNC_FLUSH });
  return new Response(Readable.toWeb(Readable.fromWeb(res.body as never).pipe(zip)) as ReadableStream, { status: res.status, headers });
}
const requestOf = (rq: IncomingMessage, port: number, body?: ReadableStream): Request => {
  const headers = new Headers();
  for (const [k, v] of Object.entries(rq.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(", ") : v);
  return new Request(`http://${rq.headers.host ?? `localhost:${port}`}${rq.url ?? "/"}`, { method: rq.method, headers, body, duplex: "half" } as RequestInit);
};
export function serve(o: ServeOptions): Promise<{ url: string; close(): void }> {
  const server = createServer(async (rq, rs) => {
    try {
      const read = rq.method === "GET" || rq.method === "HEAD";
      const req = requestOf(rq, o.port, read ? undefined : (Readable.toWeb(rq) as ReadableStream));
      const path = new URL(req.url).pathname;
      const hit = read && o.assets?.match(path) ? assetResponse(o.assets.dir, path) : null;
      const res = packed(req.headers, hit ?? (await o.fetch(req)));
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
  // 即時連線：網站回 101 才接起來，兩頭的話互相轉。
  const live = new WebSocketServer({ noServer: true });
  server.on("upgrade", (rq, socket, head) => {
    void o.fetch(requestOf(rq, o.port)).then((res) => {
      const far = (res as Response & { webSocket?: FakeSocket }).webSocket;
      if (res.status !== 101 || !far) return void socket.end(`HTTP/1.1 ${res.status} No\r\nconnection: close\r\n\r\n`);
      live.handleUpgrade(rq, socket, head, (ws) => {
        far.addEventListener("message", (e) => ws.send(e.data));
        far.addEventListener("close", (e) => ws.close(e.code, e.reason));
        ws.on("message", (d) => far.readyState === 1 && far.send(d.toString()));
        ws.on("close", (code, why) => far.close(code, why.toString()));
        ws.on("error", () => far.close(1011));
        far.accept();
      });
    }, () => socket.destroy());
  });
  return new Promise((ok) => server.listen(o.port, () => ok({ url: `http://localhost:${o.port}`, close: () => server.close() })));
}
