/**
 * 放在杜杜龍 NAS 上的影片小站：只做四件事。永遠不會刪檔案；會動到影片資料夾的只有第 3、4 件。
 * 幾分鐘一輪、最多登記幾支、同時最多送幾支，都聽行動大學後台「NAS 影片庫」的，這裡不寫死。
 * 1. 給有簽名、還沒過期的影片網址（/v/<編號>.mp4）；其他網址一律 404，列不出有哪些檔案。
 * 2. 每一輪看一次資料夾，新的、改過的影片把資料和縮小的封面送給行動大學登記。
 * 3. 在行動大學刪掉的，把檔案搬進「垃圾桶」資料夾；拿回來的搬回原位（trash.mjs）。
 * 4. 在行動大學改過名字、說明、標籤的，寫回檔名和資料檔（edits.mjs）。
 */
import { execFile } from "node:child_process";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";
import { promisify } from "node:util";
import { edit } from "./edits.mjs";
import { allowed, hmac, inside, rangeOf, scan, sha256, VER } from "./lib.mjs";
import { disk, tally } from "./now.mjs";
import { trash } from "./trash.mjs";

const run = promisify(execFile);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 一個請求的回應。films＝現在有哪些影片（編號 → 位置）；count＝計數（now.mjs）；wake＝後台按了「馬上同步」。 */
export function handler({ key, root, films, site, count = tally(), wake = () => undefined }) {
  return async (req, res) => {
    const end = (code, headers = {}) => res.writeHead(code, { "cache-control": "no-store", "x-content-type-options": "nosniff", ...headers }).end();
    try {
      // iPhone 下載時是用程式抓的：只准行動大學。
      const from = req.headers.origin === site ? { "access-control-allow-origin": site, "access-control-allow-credentials": "true", vary: "origin" } : {};
      if (req.method === "OPTIONS") return end(204, { ...from, "access-control-allow-methods": "GET, HEAD", "access-control-allow-headers": req.headers["access-control-request-headers"] ?? "range", "access-control-max-age": "86400" });
      const url = new URL(req.url, "http://nas");
      if (url.pathname === "/ok") return end(204);
      if (url.pathname === "/sync" && req.method === "POST") return allowed(key, url) ? (wake(), end(202)) : end(403);
      const id = /^\/v\/([\w-]{1,64})\.mp4$/.exec(url.pathname)?.[1];
      if (!id || !["GET", "HEAD"].includes(req.method)) return end(404);
      if (!allowed(key, url)) return end(403, from);
      const film = films().get(id);
      const file = film && (await inside(root, film.file).catch(() => null));
      const s = file && (await stat(file).catch(() => null));
      if (!s) return end(404, from);
      const r = rangeOf(req.headers.range, s.size);
      const name = url.searchParams.get("n");
      const base = {
        ...from, "content-type": "video/mp4", "accept-ranges": "bytes", "cache-control": "private, max-age=10800", "x-content-type-options": "nosniff", etag: `"${s.size.toString(36)}-${Math.round(s.mtimeMs).toString(36)}"`,
        "content-disposition": `${url.searchParams.get("d") === "1" ? "attachment" : "inline"}${name ? `; filename*=UTF-8''${encodeURIComponent(name)}` : ""}`,
      };
      if (r === "bad") return end(416, { ...base, "content-range": `bytes */${s.size}` });
      const [a, z] = r ? [r.from, r.to] : [0, s.size - 1];
      // 同時看的人太多：新的先不播，前台會安靜換成別支；已經在看的（從中間接著要）照給，不要大家一起卡住。
      if (req.method === "GET" && a === 0 && count.full()) return end(503, { ...from, "retry-after": "20" });
      res.writeHead(r ? 206 : 200, { ...base, "content-length": z - a + 1, ...(r ? { "content-range": `bytes ${a}-${z}/${s.size}` } : {}) });
      if (req.method === "HEAD") return res.end();
      const body = createReadStream(file, { start: a, end: z });
      const ended = count.start(a === 0 && z > 1); // iPhone 會先只要前兩個位元組，那不算播
      // 手機滑走、關掉：馬上停止讀硬碟。
      res.on("close", () => {
        ended(body.bytesRead);
        body.destroy();
      });
      body.on("error", () => res.destroy());
      body.pipe(res);
    } catch {
      if (!res.headersSent) end(400);
      else res.destroy();
    }
  };
}

/** 送給行動大學：每一次都簽名。正式版還不認得（404）就改問預覽版；沒有預覽版時那一次一樣回 404。 */
export async function send({ key, site, fetcher = fetch }, method, path, body) {
  const at = Math.floor(Date.now() / 1000);
  const url = new URL(path, site);
  const headers = { "content-type": method === "POST" ? "application/json" : "image/jpeg", "x-nas-at": String(at), "x-nas-sign": hmac(key, `${at}\n${url.pathname}\n${sha256(body)}`) };
  const ask = (extra) => fetcher(url, { method, body, headers: { ...headers, ...extra }, signal: AbortSignal.timeout(60_000) });
  let res = await ask();
  if (res.status === 404) res = await ask({ cookie: "hg_preview=1" });
  if (!res.ok) throw new Error(`行動大學回 ${res.status}`);
  return res.json();
}
/** 封面縮成最寬 640、JPG；沒有這個工具或圖壞了就不送（影片照樣登記）。 */
async function small(file) {
  const { stdout } = await run("vipsthumbnail", [file, "--size", "640x640>", "-o", ".jpg[Q=78,strip]"], { encoding: "buffer", maxBuffer: 5_000_000, timeout: 30_000 });
  return stdout;
}
/** 把還沒送過、或改過的送出去，一次 20 支；most＝最多登記幾支新的（登記過的改了都會送）；done 記「編號 → 送過的樣子」，斷掉了下次從還沒送的接著做。 */
export async function push(o, films, done, { save = async () => undefined, shrink = small, wait = 1500, most = Infinity } = {}) {
  let room = most;
  const todo = [...films.values()].filter((x) => done[x.id] !== x.mark && (x.id in done || room-- > 0));
  let n = 0;
  for (let i = 0; i < todo.length; i += 20) {
    const part = todo.slice(i, i + 20);
    const got = await send(o, "POST", "/api/v3/depot/nas", JSON.stringify({ items: part.map((x) => x.send) }));
    for (const id of got.cover ?? []) {
      const cover = films.get(id)?.cover;
      const pic = cover && (await shrink(cover).catch(() => null));
      if (pic?.length) await send(o, "PUT", `/api/v3/depot/nas/${id}/cover`, pic);
    }
    for (const x of part) done[x.id] = x.mark;
    await save(done);
    n += part.length;
    if (i + 20 < todo.length) await sleep(wait);
  }
  return n;
}

/** 送過、現在找不到的：連續兩輪（大約二十分鐘）都沒有才算不見，免得只是同步到一半。missed 記「編號 → 幾輪沒看到」。 */
export function lost(films, done, missed) {
  for (const id of missed.keys()) if (films.has(id) || !(id in done)) missed.delete(id);
  for (const id of Object.keys(done)) if (!films.has(id)) missed.set(id, (missed.get(id) ?? 0) + 1);
  return [...missed].flatMap(([id, n]) => (n >= 2 ? [id] : []));
}
/** 告訴行動大學哪些不見了，那邊會下架。一次不見太多時那邊回 hold：先不動，下一輪再問。檔案放回來會當成新的再送一次，就回來了。 */
export async function gone(o, films, done, missed, { save = async () => undefined } = {}) {
  const ids = lost(films, done, missed);
  let n = 0;
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const got = await send(o, "POST", "/api/v3/depot/nas/gone", JSON.stringify({ ids: part, n: ids.length - i, total: Object.keys(done).length }));
    if (got.hold) return { n, hold: ids.length - i };
    for (const id of part) delete done[id];
    await save(done);
    n += part.length;
  }
  return { n, hold: 0 };
}

/** 一直重複做，兩輪中間等 ms()；wake＝不要等了，馬上再做一輪（正在做的時候按的，做完接著再做一輪）。 */
export function repeat(job, ms) {
  let up = null;
  let again = false;
  const nap = () => new Promise((done) => {
    const t = setTimeout(done, again ? 0 : ms());
    up = () => (clearTimeout(t), done());
    again = false;
  });
  const go = async () => {
    for (;;) {
      await job();
      await nap();
      up = null;
    }
  };
  return { go, wake: () => (up ? up() : void (again = true)) };
}

async function main() {
  const env = (k) => process.env[k] || (console.error(`沒有設定 ${k}`), process.exit(1));
  const [key, root] = [env("NAS_SECRET"), env("VIDEO_DIR")];
  const site = process.env.SITE || "https://learn.hglobal1985.com";
  const book = process.env.STATE_FILE || "/state/sent.json";
  const bin = `${dirname(book)}/trash.json`;
  const o = { key, site };
  const load = async (p) => JSON.parse(await readFile(p, "utf8").catch(() => "{}"));
  const put = async (p, d) => {
    await mkdir(dirname(p), { recursive: true });
    await writeFile(`${p}.new`, JSON.stringify(d));
    await rename(`${p}.new`, p);
  };
  const [done, kept] = [await load(book), await load(bin)];
  const save = (d) => put(book, d);
  const missed = new Map();
  const count = tally();
  let films = new Map();
  /** 行動大學後台現在的設定；most＝最多登記幾支，0＝先不登記新的。問到以前什麼都不送。 */
  let told = { edits: [], most: 0, lines: 0, every: 10 };

  /** 報告現在的狀況，順便問：哪些要在垃圾桶、哪些要改名字、後台怎麼設定。 */
  const ask = async (back) => {
    const now = { ver: VER, films: films.size, bytes: [...films.values()].reduce((n, x) => n + x.send.bytes, 0), bin: Object.values(kept).filter((x) => x.length).length, ...count.now(), ...(await disk(root).catch(() => ({}))) };
    told = { ...told, ...(await send(o, "POST", "/api/v3/depot/nas/todo", JSON.stringify({ back, now }))) };
    count.limit(told.lines);
    return told;
  };
  const round = async () => {
    films = await scan(root, films);
    const all = [...films.values()];
    console.log(`影片 ${all.length} 支、${(all.reduce((n, x) => n + x.send.bytes, 0) / 1e9).toFixed(1)} GB；有封面 ${all.filter((x) => x.cover).length}、有資料檔 ${all.filter((x) => x.send.info).length}、送過 ${all.filter((x) => done[x.id]).length}`);
    const t = await trash(root, films, done, kept, { ask, save: async (k, d) => (await put(bin, k), save(d)) });
    if (t.put || t.back || t.lost.length) console.log(`垃圾桶：放進去 ${t.put} 支、拿回來 ${t.back} 支、已經清掉 ${t.lost.length} 支`);
    // 拿回來但檔案已經清掉的：當成不見了，讓那邊下架。
    for (const id of t.lost) {
      done[id] = "gone";
      missed.set(id, 1);
    }
    const n = told.edits.length ? await edit(films, told.edits) : 0;
    if (n) {
      console.log(`照行動大學改好 ${n} 支`);
      films = await scan(root, films);
    }
    const off = await gone(o, films, done, missed, { save });
    if (off.n || off.hold) console.log(`不見的：下架了 ${off.n} 支${off.hold ? `；另外 ${off.hold} 支一次太多，等後台確認` : ""}`);
    console.log(`這次送了 ${await push(o, films, done, { save, most: Math.max(0, told.most - Object.keys(done).length) })} 支`);
  };
  const { go, wake } = repeat(() => round().catch((e) => console.error("這一輪沒有做完：", e.message)), () => Math.max(1, told.every) * 60_000);

  const server = createServer({ requestTimeout: 30_000, headersTimeout: 15_000 }, handler({ key, root, films: () => films, site, count, wake }));
  server.maxConnections = 1000;
  server.listen(Number(process.env.PORT || 8080));
  await go();
}
if (import.meta.main) await main();
