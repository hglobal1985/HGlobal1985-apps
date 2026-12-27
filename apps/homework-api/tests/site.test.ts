import assert from "node:assert/strict";
import { test } from "node:test";
import { serveStatic, type StaticFiles } from "../../../packages/server-shared/src/site.ts";

const files: StaticFiles = {
  "/index.html": { type: "text/html; charset=utf-8", data: Buffer.from("<html>app</html>").toString("base64") },
  "/_expo/static/js/web/a.js": { type: "text/javascript; charset=utf-8", data: Buffer.from("console.log(1)").toString("base64") },
};

test("靜態檔：App 路由回 index.html、靜態檔長期快取、找不到的檔案 404", async () => {
  const app = serveStatic(new Request("https://learn.test/course/abc"), files);
  assert.equal(app.status, 200);
  assert.equal(await app.text(), "<html>app</html>");
  const js = serveStatic(new Request("https://learn.test/_expo/static/js/web/a.js"), files);
  assert.match(js.headers.get("cache-control") ?? "", /immutable/);
  assert.equal(serveStatic(new Request("https://learn.test/missing.png"), files).status, 404);
});

test("靜態檔：網址有不完整的 %XX 不會讓網站壞掉（2026-11-21 修正：原本回 500）", async () => {
  const res = serveStatic(new Request("https://learn.test/%E0%A4%A"), files);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "<html>app</html>");
});

test("靜態檔：有預先壓好的版本、瀏覽器收 Brotli 才送壓好的那一份（杜杜龍 2026-12-12）", async () => {
  const { brotliCompressSync, brotliDecompressSync } = await import("node:zlib");
  const src = "console.log('hello');".repeat(400);
  const withBr: StaticFiles = { ...files, "/_expo/static/js/web/b.js": { type: "text/javascript; charset=utf-8", data: Buffer.from(src).toString("base64"), br: brotliCompressSync(Buffer.from(src)).toString("base64") } };
  const url = "https://learn.test/_expo/static/js/web/b.js";
  // 收 Brotli：送壓好的，標明編碼，內容解開後和原始一樣
  const packed = serveStatic(new Request(url, { headers: { "accept-encoding": "gzip, deflate, br" } }), withBr);
  assert.equal(packed.headers.get("content-encoding"), "br");
  assert.equal(packed.headers.get("vary"), "accept-encoding");
  const bytes = Buffer.from(await packed.arrayBuffer());
  assert.equal(packed.headers.get("content-length"), String(bytes.length));
  assert.ok(bytes.length < src.length / 5, "真的有變小");
  assert.equal(brotliDecompressSync(bytes).toString(), src);
  // 不收 Brotli：送原始內容，不標編碼
  const plain = serveStatic(new Request(url, { headers: { "accept-encoding": "gzip" } }), withBr);
  assert.equal(plain.headers.get("content-encoding"), null);
  assert.equal(await plain.text(), src);
  // Cloudflare 會改寫 accept-encoding：以 request.cf.clientAcceptEncoding（瀏覽器真正送的）為準
  const cfReq = Object.assign(new Request(url, { headers: { "accept-encoding": "gzip, br" } }), { cf: { clientAcceptEncoding: "gzip" } });
  assert.equal(serveStatic(cfReq, withBr).headers.get("content-encoding"), null);
  // 分段讀取一律用原始內容
  const part = serveStatic(new Request(url, { headers: { "accept-encoding": "br", range: "bytes=0-9" } }), withBr);
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-encoding"), null);
  assert.equal(await part.text(), src.slice(0, 10));
  // 沒有預先壓好的檔案（例如 index.html）照舊
  assert.equal(serveStatic(new Request("https://learn.test/", { headers: { "accept-encoding": "br" } }), withBr).headers.get("content-encoding"), null);
});
