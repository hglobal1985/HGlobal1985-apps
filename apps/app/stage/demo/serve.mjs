/**
 * 短影音舞台的示範伺服器（全部假資料）：
 *   node --no-warnings apps/app/stage/demo/serve.mjs --port 8820
 *   http://localhost:8820/            訪客
 *   http://localhost:8820/?as=member  會員；?first=y1 指定第一支；?only=y 只留 YouTube
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { assetResponse, serve } from "../../../../packages/devkit/src/http.ts";
import { reelPage } from "../../../learn/src/shell/reel-page.ts";
import { buildStage } from "../build.mjs";
import { demoCaptions, demoFeed } from "./data.ts";
import { makeMedia, tinyOf } from "./make.mjs";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
/** 和正式站一樣壓縮再送，量到的大小才是真的。 */
const packed = (body, type) => new Response(gzipSync(body, { level: 6 }), { headers: { "content-type": type, "content-encoding": "gzip", "cache-control": "no-store" } });
/** 影片要能只拿一段（瀏覽器播 MP4 一定會用到）。 */
function ranged(req, file, type) {
  const all = readFileSync(file);
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (!m) return new Response(all, { headers: { "content-type": type, "accept-ranges": "bytes", "content-length": String(all.length) } });
  const from = Number(m[1]);
  const to = Math.min(all.length - 1, m[2] ? Number(m[2]) : from + 512 * 1024 - 1);
  return new Response(all.subarray(from, to + 1), { status: 206, headers: { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${all.length}`, "content-length": String(to - from + 1) } });
}

export async function startDemo({ port = 8820, minify = true, app = { js: [], css: [] } } = {}) {
  const MEDIA = makeMedia();
  const assets = await buildStage({ minify, app });
  const events = [];
  const s = await serve({
    port,
    async fetch(req) {
      const u = new URL(req.url);
      const p = u.pathname;
      const member = u.searchParams.get("as") === "member" || /as=member/.test(req.headers.get("cookie") ?? "");
      if (p.startsWith("/api/v2/media/demo/")) {
        const f = join(MEDIA, p.slice(19).replace(/\.\./g, ""));
        if (p.endsWith(".mp4")) return ranged(req, f, "video/mp4");
        return assetResponse(MEDIA, p.slice(19)) ?? new Response("沒有這個檔案", { status: 404 });
      }
      if (p === "/api/v3/demo/captions") return json(demoCaptions);
      if (p === "/api/v3/reels/feed") return json(demoFeed(u.searchParams.get("tab") ?? "for", Number(u.searchParams.get("cursor") ?? 0), tinyOf, !member));
      if (p === "/api/v3/reels/events") return events.push(...(await req.json()).events), new Response(null, { status: 204 });
      if (p.startsWith("/api/v3/likes/")) return json({ likes: 88 });
      if (p.startsWith("/api/v3/follows/")) return json({ subs: 1281 });
      if (p === "/demo/events") return json(events);
      if (p.startsWith("/api/")) return json({ error: { code: "demo", message: "示範伺服器沒有這個功能" } }, 404);
      const feed = demoFeed("for", 0, tinyOf, !member);
      const first = u.searchParams.get("first");
      if (first) feed.items.unshift(...feed.items.splice(feed.items.findIndex((e) => e.id === `r-${first}`), 1));
      const only = u.searchParams.get("only"); // ?only=y：只留 YouTube；m＝自己的影片、h＝串流
      if (only) feed.items = feed.items.filter((e) => e.id.startsWith(`r-${only}`));
      const viewer = member ? { id: "m-demo", name: "林示範", avatar: null } : null;
      return packed(reelPage({ feed, who: member ? "member" : "guest", boot: { sha: "demo", viewer, unknown: false, front: {}, data: {} }, assets, meta: { title: "寰宇行動大學", url: u.origin + p }, ua: req.headers.get("user-agent") ?? "", unread: member ? 3 : 0 }), "text/html; charset=utf-8");
    },
    assets: { dir: DIST, match: (p) => p.startsWith("/_hg/") || p === "/sw.js" },
  });
  return { ...s, events, assets };
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--port");
  const s = await startDemo({ port: at > 0 ? Number(process.argv[at + 1]) : 8820, minify: !process.argv.includes("--dev") });
  console.log(`短影音示範：${s.url}/ （會員：${s.url}/?as=member）`);
}
