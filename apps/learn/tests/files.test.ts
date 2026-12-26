/** 公開檔案（程式檔、字型、圖示）從檔案桶拿：網址對到哪裡、檔頭、最前面那一層小程式、部署時放檔案和清舊檔。 */
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { test } from "node:test";
import { fakeR2 } from "../../../packages/devkit/src/index.ts";
import edge from "../edge/index.ts";
import { packedFiles } from "../src/shell/packed.ts";
import { storedAt, storedFile } from "../src/shell/stored.ts";
import { type Bucket, keep, toDelete, toKeep } from "../scripts/keep.mjs";

test("哪些網址是公開檔案、放在哪裡", () => {
  assert.equal(storedAt("/_expo/static/js/web/%5B...path%5D-1.js")!.key, "static-old/_expo/static/js/web/[_dots_path]-1.js");
  assert.equal(storedAt("/_hg/stage-12.js")!.cache, "public, max-age=31536000, immutable");
  assert.deepEqual([storedAt("/fonts/a.woff2")!.key, storedAt("/fonts/a.woff2")!.cache], ["static-web/fonts/a.woff2", "public, max-age=604800"]);
  assert.deepEqual([storedAt("/share-card.jpg")!.key, storedAt("/share-card.jpg")!.cache], ["static-web/share-card.jpg", "public, max-age=86400"]);
  for (const p of ["/", "/find", "/office/cover", "/shell.json", "/sw.js", "/fonts/../backups/a.json", "/night/a.png", "/api/v2/media/pub", "/%E0%A4%A"]) assert.equal(storedAt(p), null, p);
});
test("前台自己帶的檔案（apps/app/public）在正式站都有地方放：漏了的話本機看得到，上線才變成空白", () => {
  const dir = join(import.meta.dirname, "../../app/public");
  const all = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !/LICENSE/.test(f.name)).map((f) => `/${relative(dir, join(f.parentPath, f.name))}`);
  assert.ok(all.length > 20);
  assert.deepEqual(all.filter((path) => !storedAt(path) && path !== "/manifest.webmanifest"), []);
  assert.equal(storedAt("/chat/comment.svg")!.key, "static-web/chat/comment.svg");
  for (const p of ["/chat", "/chat/12", "/chat/a.png", "/a.svg"]) assert.equal(storedAt(p), null, p);
});
test("壓好的優先；檔頭對；沒有就是沒有", async () => {
  const r2 = fakeR2();
  await r2.put("static-old/_expo/a-1.js.br", "壓好的");
  await r2.put("static-web/icon-192.png", "圖");
  await r2.put("static-web/office/x.mjs.br", "元件");
  const js = (await storedFile(r2, "/_expo/a-1.js"))!;
  assert.deepEqual([js.headers.get("content-type"), js.headers.get("content-encoding"), js.headers.get("x-content-type-options")], ["text/javascript; charset=utf-8", "br", "nosniff"]);
  const pic = (await storedFile(r2, "/icon-192.png"))!;
  assert.deepEqual([pic.headers.get("content-type"), pic.headers.get("content-encoding"), await pic.text()], ["image/png", null, "圖"]);
  assert.equal((await storedFile(r2, "/office/x.mjs"))!.headers.get("access-control-allow-origin"), "*");
  assert.equal(await (await storedFile(r2, "/icon-192.png", true))!.text(), "");
  assert.equal(await storedFile(r2, "/_expo/none.js"), null);
});
test("最前面那一層：檔案自己回答；其他的拿掉登入資料再轉給網站", async () => {
  const r2 = fakeR2();
  await r2.put("static-old/_hg/a.js", "程式");
  const seen: Request[] = [];
  const APP = { fetch: async (r: string | Request) => (seen.push(r as Request), new Response("網站")) };
  const ask = (path: string, init: RequestInit = {}) => edge.fetch(new Request(`https://learn.test${path}`, { ...init, headers: { cookie: "a=1", authorization: "Bearer x", range: "bytes=0-9" } }), { MEDIA: r2, APP });
  assert.equal(await (await ask("/_hg/a.js")).text(), "程式");
  assert.equal(seen.length, 0);
  assert.equal(await (await ask("/api/v2/media/pub?k=cover%2Fa.jpg&v=1")).text(), "網站");
  const r = seen[0]!;
  assert.deepEqual([r.url, r.headers.get("cookie"), r.headers.get("authorization"), r.headers.get("range")], ["https://learn.test/api/v2/media/pub?k=cover%2Fa.jpg&v=1", null, null, "bytes=0-9"]);
  assert.equal(await (await ask("/_hg/old.js")).text(), "網站", "檔案桶沒有的，交給網站回答");
});
test("最前面那一層：找不到的不存；完整的檔案寫明可以只拿一段（iPhone 播影片要）", async () => {
  const say = (res: Response) => edge.fetch(new Request("https://learn.test/api/v3/media/clip?k=1"), { MEDIA: fakeR2(), APP: { fetch: async () => res } });
  assert.equal((await say(new Response("沒有", { status: 404 }))).headers.get("cache-control"), "no-store");
  assert.equal((await say(new Response("沒有", { status: 404, headers: { "cache-control": "public, max-age=300" } }))).headers.get("cache-control"), "public, max-age=300");
  assert.equal((await say(new Response("影片", { headers: { "cache-control": "public, max-age=9" } }))).headers.get("accept-ranges"), "bytes");
  assert.equal((await say(new Response("一段", { status: 206 }))).headers.get("accept-ranges"), null);
});
test("包在程式裡的三個檔", async () => {
  const a = packedFiles({ "/shell.json": "{}", "/sw.js": "1" });
  assert.equal((await a.fetch("https://x.test/shell.json?a=1")).headers.get("content-type"), "application/json; charset=utf-8");
  assert.equal((await a.fetch("https://x.test/other.json")).status, 404);
});

const DAY = 86_400_000;
const bucketOf = (r2: ReturnType<typeof fakeR2>, at: Record<string, number> = {}): Bucket & { puts: string[]; gone: string[] } => {
  const puts: string[] = [];
  const gone: string[] = [];
  return {
    puts, gone,
    list: async (prefix) => (await r2.list({ prefix })).objects.map((o) => ({ key: o.key, size: o.size, at: at[o.key] ?? 0 })),
    put: async (key, data) => (puts.push(key), void (await r2.put(key, data))),
    text: async (key) => (await r2.get(key))!.text(),
    remove: async (key) => (gone.push(key), void (await r2.delete(key))),
  };
};
test("部署時放檔案：沒傳過的才傳，內容換了的元件才重傳，三個自己帶的檔不放", async () => {
  const dir = mkdtempSync(join(tmpdir(), "keep-"));
  const put = (name: string, text: string) => (mkdirSync(join(dir, name, ".."), { recursive: true }), writeFileSync(join(dir, name), text));
  put("shell.json", "{}");
  put("sw.js", "1");
  put("_headers", "x");
  put("_expo/static/js/web/entry-0123456789.js", "a".repeat(4000));
  put("icon-192.png", "圖");
  const r2 = fakeR2();
  const b = bucketOf(r2);
  const files = toKeep(dir);
  assert.deepEqual(files.map((f) => f.key).sort(), ["static-old/_expo/static/js/web/entry-0123456789.js.br", "static-web/icon-192.png"]);
  await keep(b, files, "v1", { now: DAY * 100, log: () => undefined });
  assert.equal(b.puts.filter((k) => !k.endsWith(".json")).length, 2);
  b.puts.length = 0;
  await keep(b, toKeep(dir), "v2", { now: DAY * 101, log: () => undefined });
  assert.deepEqual(b.puts.filter((k) => !k.endsWith(".json")), [], "一樣的檔不重傳");
  put("icon-192.png", "新圖");
  await keep(b, toKeep(dir), "p", { now: DAY * 102, preview: true, log: () => undefined });
  assert.equal(await (await r2.get("static-web/icon-192.png"))!.text(), "圖", "預覽版不可以換掉正式站正在用的圖示");
  await keep(b, toKeep(dir), "v3", { now: DAY * 103, log: () => undefined });
  assert.equal(await (await r2.get("static-web/icon-192.png"))!.text(), "新圖");
});
test("清舊檔：最新 10 版和 14 天內的都留著", () => {
  const now = DAY * 100;
  const builds = Array.from({ length: 12 }, (_, i) => ({ key: `static-old/_builds/${i}.json`, at: DAY * (60 + i), files: [`static-old/_expo/${i}.js`, "static-old/_expo/same.js"] }));
  const objects = builds.flatMap((x) => [x.key, ...x.files]).map((key) => ({ key, at: DAY * 60 }));
  assert.deepEqual([...new Set(toDelete(builds, objects, now))].sort(), ["static-old/_builds/0.json", "static-old/_builds/1.json", "static-old/_expo/0.js", "static-old/_expo/1.js"]);
  assert.deepEqual(toDelete([], objects, now), [], "清單讀不到就什麼都不刪");
  assert.deepEqual(toDelete(builds, objects.map((o) => ({ ...o, at: now - DAY })), now), [], "剛放上去的不刪");
});
