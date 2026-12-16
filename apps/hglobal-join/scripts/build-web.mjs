// 把 src/web 的網頁（HTML＋CSS＋JS）組成單一檔案、內嵌進 Worker（輕量網頁版 App：不用 Expo、不用 packages/ui，首頁一次傳完）。
// 產生 .generated/web.js：export const pages = { order, admin, done, invite }。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const dir = new URL("../src/web/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), "utf8");
// 輕度壓縮：去掉整行註解與行首空白（不改程式本身；Cloudflare 傳輸時另外會壓縮）。
const slim = (s) =>
  s
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("//") && !l.startsWith("/*") && !l.startsWith("*"))
    .join("\n");
const css = slim(read("style.css"));
const auth = slim(read("auth.js"));
const build = (html, js) =>
  read(html)
    .replace("/*CSS*/", () => css)
    .replace("/*AUTH*/", () => auth)
    .replace("/*JS*/", () => (js ? slim(read(js)) : ""));
const pages = { order: build("order.html", "app.js"), admin: build("admin.html", "admin.js"), done: build("done.html", ""), invite: build("invite.html", "invite.js") };
mkdirSync(new URL("../.generated/", import.meta.url), { recursive: true });
writeFileSync(new URL("../.generated/web.js", import.meta.url), `export const pages = ${JSON.stringify(pages)};\n`);
for (const [k, v] of Object.entries(pages)) console.log(`${k}: ${(Buffer.byteLength(v) / 1024).toFixed(1)} KiB`);
