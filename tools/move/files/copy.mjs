/**
 * 把舊檔案桶（美國東岸）的檔案抄到新檔案桶（亞洲）。舊的不動，留著當備份。
 *   node --no-warnings tools/move/files/copy.mjs <記錄檔.json> [--check] [--keep]
 * 第一次抄全部；之後再跑只抄「新增的、內容變過的」。--check＝只比對、不抄。--keep＝做完不刪掉臨時小程式。
 * 記錄檔記著每個檔抄過來時的內容編號，用來判斷舊的後來有沒有再改過。
 * 不抄：每週備份（留在舊桶）、舊網站沒有編號的字型和元件（新網站部署時自己放）。
 * 演練站要有真的圖片和影片時：--rehearsal＝從新檔案桶抄到演練用的 rehearsal-files。
 */
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { account, cf, each, wrangler } from "../../../apps/learn/scripts/cloud.mjs";

const NAME = "rehearsal-copy";
const SKIP = /^(?:backups|static-web)/;
const [book, ...flags] = process.argv.slice(2);
const [from, to] = flags.includes("--rehearsal") ? ["hg-learn-files", "rehearsal-files"] : ["learn", "hg-learn-files"];
if (!book) throw new Error("用法：node tools/move/files/copy.mjs <記錄檔.json> [--check] [--keep]");
const done = existsSync(book) ? JSON.parse(readFileSync(book, "utf8")) : {};
const token = randomBytes(32).toString("hex");

const dir = mkdtempSync(join(tmpdir(), "copy-"));
writeFileSync(join(dir, "wrangler.json"), JSON.stringify({
  name: NAME, main: fileURLToPath(new URL("worker.js", import.meta.url)), compatibility_date: "2026-11-01", workers_dev: true, preview_urls: false,
  r2_buckets: [{ binding: "OLD", bucket_name: from }, { binding: "NEW", bucket_name: to }], vars: { TOKEN: token },
}));
wrangler(["deploy", "-c", join(dir, "wrangler.json")]);
const host = `https://${NAME}.${(await cf(`/accounts/${account()}/workers/subdomain`)).result.subdomain}.workers.dev`;
const ask = async (path, body) => {
  let last;
  for (let i = 0; i < 12; i++) {
    if (i) await new Promise((r) => setTimeout(r, 3000));
    try {
      const res = await fetch(host + path, { method: body ? "POST" : "GET", headers: { "x-token": token }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(600_000) });
      if (res.ok) return await res.json();
      last = res.status;
    } catch (e) {
      last = e?.message;
    }
  }
  throw new Error(`臨時小程式沒有回答：${last}`);
};
const listAll = async (which) => {
  const out = [];
  let cursor = "";
  do {
    const r = await ask(`/?which=${which}&cursor=${encodeURIComponent(cursor)}`);
    out.push(...r.list);
    cursor = r.cursor;
  } while (cursor);
  return out;
};
const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

try {
  const old = (await listAll("old")).filter((o) => !SKIP.test(o.key));
  let now = new Map((await listAll("new")).map((o) => [o.key, o]));
  // 同一個內容編號抄過了、大小也對，就不用再抄。
  const same = (o) => now.get(o.key)?.size === o.size && (now.get(o.key).etag === o.etag || done[o.key] === o.etag);
  const todo = old.filter((o) => !same(o));
  console.log(`舊桶 ${old.length} 個、${mb(old.reduce((n, o) => n + o.size, 0))}；要抄 ${todo.length} 個、${mb(todo.reduce((n, o) => n + o.size, 0))}`);
  if (!flags.includes("--check")) {
    // 大的一個一包，小的湊成一包，一包最多 40 個或 24 MB。
    const packs = [];
    let pack = { keys: [], size: 0 };
    for (const o of [...todo].sort((a, b) => b.size - a.size)) {
      if (pack.keys.length && (pack.keys.length >= 40 || pack.size + o.size > 24 << 20)) {
        packs.push(pack);
        pack = { keys: [], size: 0 };
      }
      pack.keys.push(o.key);
      pack.size += o.size;
    }
    if (pack.keys.length) packs.push(pack);
    const bad = [];
    let sent = 0;
    let told = Date.now();
    const save = () => writeFileSync(book, JSON.stringify(done));
    await each(packs, 10, async (p) => {
      let keys = p.keys;
      for (let i = 0; i < 4 && keys.length; i++) {
        const r = await ask("/", { keys });
        for (const x of r) if (x.ok) done[x.key] = x.etag;
        keys = r.filter((x) => !x.ok && !x.gone).map((x) => x.key);
      }
      bad.push(...keys);
      sent += p.size;
      if (Date.now() - told < 15_000) return;
      told = Date.now();
      save();
      console.log(`抄了 ${mb(sent)}`);
    });
    save();
    if (bad.length) console.log(`抄不過去的 ${bad.length} 個：\n${bad.slice(0, 50).join("\n")}`);
    now = new Map((await listAll("new")).map((o) => [o.key, o]));
  }
  const wrong = old.filter((o) => !same(o));
  console.log(wrong.length ? `還有 ${wrong.length} 個對不上，例如 ${wrong.slice(0, 5).map((o) => o.key).join("、")}` : `全部對上：${old.length} 個檔案的大小和內容都一樣`);
  if (wrong.length) process.exitCode = 1;
} finally {
  if (!flags.includes("--keep")) await cf(`/accounts/${account()}/workers/scripts/${NAME}`, { method: "DELETE" });
}
