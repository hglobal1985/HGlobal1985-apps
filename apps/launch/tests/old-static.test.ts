import assert from "node:assert/strict";
import { test } from "node:test";
import { brotliCompressSync, brotliDecompressSync } from "node:zlib";
import type { Env } from "../src/d1.ts";
import { isBuildFile, serveOldStatic } from "../src/old-static.ts";
import { buildFiles, KEEP_BUILDS, toDelete } from "../scripts/keep-static.mjs";

const DAY = 86400_000;
const bucket = (m: Map<string, Uint8Array>) => ({ MEDIA: { get: async (k: string) => (m.has(k) ? { body: m.get(k), size: m.get(k)!.byteLength } : null) } }) as unknown as Env;

test("更新後舊畫面照常能用：上一版的程式檔從保留區找得到、可以長期快取；沒有的照樣 404", async () => {
  const js = brotliCompressSync(Buffer.from("console.log('舊版')"));
  const files = buildFiles({
    "/_expo/static/js/web/[...path]-abc.js": { type: "text/javascript", data: "xx", br: js.toString("base64") },
    "/assets/a.1f.png": { type: "image/png", data: Buffer.from("png").toString("base64") },
    "/index.html": { type: "text/html", data: "xx" },
  });
  assert.deepEqual([...files.keys()], ["static-old/_expo/static/js/web/[_dots_path]-abc.js.br", "static-old/assets/a.1f.png"], "網頁本身不留（要一直是最新的）");
  const env = bucket(new Map([...files].map(([k, v]) => [k, Buffer.from(v as string, "base64")])));
  const get = (p: string) => serveOldStatic(new Request(`https://learn.test${p}`), env, new URL(`https://learn.test${p}`).pathname);
  const r = (await get("/_expo/static/js/web/%5B...path%5D-abc.js"))!;
  assert.equal(r.headers.get("content-encoding"), "br");
  assert.match(r.headers.get("content-type")!, /javascript/);
  assert.match(r.headers.get("cache-control")!, /immutable/);
  assert.equal(brotliDecompressSync(Buffer.from(await r.arrayBuffer())).toString(), "console.log('舊版')");
  assert.equal((await get("/assets/a.1f.png"))!.headers.get("content-encoding"), null);
  assert.equal(await get("/_expo/static/js/web/none.js"), null);
  assert.equal(isBuildFile("/course/abc.js"), false, "不是程式檔的網址不去找");
});

test("清舊檔：14 天內和最新 10 版都留著；沒有版本在用、又超過 14 天的才刪；讀不到清單就不刪", () => {
  const now = 100 * DAY;
  const f = (n: string) => `static-old/_expo/static/js/web/${n}.js.br`;
  const b = (i: number, ago: number, ...n: string[]) => ({ key: `static-old/_builds/${i}.json`, at: now - ago * DAY, files: n.map(f) });
  const builds = [...Array.from({ length: KEEP_BUILDS }, (_, i) => b(i, i, "shared", `n${i}`)), b(98, 13, "recent"), b(99, 40, "shared", "gone")];
  const objects = [...new Set(builds.flatMap((x) => [x.key, ...x.files]))].map((key) => ({ key, at: now - 40 * DAY }));
  objects.push({ key: f("uploading"), at: now - DAY }, { key: "locker/someone/a.png", at: 0 });
  assert.deepEqual(toDelete(builds, objects, now).sort(), [f("gone"), "static-old/_builds/99.json"].sort());
  assert.deepEqual(toDelete([], objects, now), []);
});
