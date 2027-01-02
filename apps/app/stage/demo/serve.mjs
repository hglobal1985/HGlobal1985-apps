/**
 * 短影音舞台的示範伺服器（全部假資料）：
 *   node --no-warnings apps/app/stage/demo/serve.mjs --port 8820
 *   http://localhost:8820/            訪客
 *   http://localhost:8820/?as=member  會員；?first=y1 指定第一支；?only=y 只留 YouTube
 *   --app 連整個 App 一起（要先 npm run build -w @hg/app）
 *   http://localhost:8820/?skin=xmas  穿節日佈景看
 *   http://localhost:8820/home        其他頁的外框（/find、/chat、/me、/course/1…）；/demo/down 升級中、/demo/offline 沒網路；用 LINE 的識別字串打開＝引導頁
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { assetResponse, serve } from "../../../../packages/devkit/src/http.ts";
import { lookMark } from "../../../../packages/shared/src/festival.ts";
import { tabOf } from "../../../../packages/shared/src/routes.ts";
import { offlinePage, upgradingPage } from "../../../learn/src/shell/down.ts";
import { festOf } from "../../../learn/src/shell/fest.ts";
import { framePage } from "../../../learn/src/shell/frame-page.ts";
import { guidePage, wantsGuide } from "../../../learn/src/shell/guide.ts";
import { hasNext, pageHeaders } from "../../../learn/src/shell/headers.ts";
import { reelPage } from "../../../learn/src/shell/reel-page.ts";
import { buildStage } from "../build.mjs";
import { demoCaptions, demoFeed } from "./data.ts";
import { makeMedia, tinyOf } from "./make.mjs";

const DIST = fileURLToPath(new URL("../dist/", import.meta.url));
const LEARN = fileURLToPath(new URL("../../../learn/dist/", import.meta.url));
const NONE = { js: [], css: [] };
/** 打包好的整個 App 的檔名。 */
const built = () => (existsSync(join(LEARN, "shell.json")) ? JSON.parse(readFileSync(join(LEARN, "shell.json"), "utf8")).app : NONE);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const json = (x, status = 200) => new Response(JSON.stringify(x), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
/** 和正式站一樣壓縮再送，量到的大小才是真的。 */
const packed = (body, assets, kind, who = "-") => new Response(gzipSync(body, { level: 6 }), { headers: { ...pageHeaders(assets, kind), "x-hg-who": who, ...marks(assets), "content-encoding": "gzip" } });
/** 換佈景（測試用）：打開 /demo/look?skin=xmas&files=new 以後，每一頁都是那一款；files＝假裝佈景的檔案換了一份、ver＝假裝網站更新了。 */
let worn = { skin: "", files: "", ver: "" };
const runsOf = (skin) => (skin ? [{ key: `${skin}-demo`, skin, from: 0, to: 9e15 }] : []);
const filesOf = (assets) => worn.files || assets.look;
const marks = (assets) => ({ "x-hg-ver": worn.ver || (assets.v ?? ""), "x-hg-look": lookMark(filesOf(assets), runsOf(worn.skin)[0] ?? null) });
/** 登入、登出（假的）：和正式站一樣，登入憑證網頁讀不到，另外有一個讀得到的小記號 hg_in。 */
const session = (path) => {
  const inside = !path.endsWith("/end");
  const h = new Headers({ location: "/me" });
  for (const c of [`as=${inside ? "member" : ""}; HttpOnly`, `hg_in=${inside ? 1 : ""}`]) h.append("set-cookie", `${c}; Path=/; SameSite=Lax${inside ? "" : "; Max-Age=0"}`);
  return new Response(null, { status: 302, headers: h });
};
/** 影片要能只拿一段（瀏覽器播 MP4 一定會用到）。 */
function ranged(req, file, type) {
  const all = readFileSync(file);
  const m = /bytes=(\d+)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (!m) return new Response(all, { headers: { "content-type": type, "accept-ranges": "bytes", "content-length": String(all.length) } });
  const from = Number(m[1]);
  const to = Math.min(all.length - 1, m[2] ? Number(m[2]) : from + 512 * 1024 - 1);
  return new Response(all.subarray(from, to + 1), { status: 206, headers: { "content-type": type, "accept-ranges": "bytes", "content-range": `bytes ${from}-${to}/${all.length}`, "content-length": String(to - from + 1) } });
}

/** app："real"＝背後真的載入打包好的 App；hello＝每次打開網頁先等幾毫秒，當作第一次連線的時間。 */
export async function startDemo({ port = 8820, minify = true, app = NONE, hello = 0 } = {}) {
  const MEDIA = makeMedia();
  const assets = await buildStage({ minify, app: app === "real" ? built() : app });
  const events = [];
  const speeds = [];
  /** tabs＝後台排的分類順序（測試時可以改）。 */
  const out = { tabs: undefined };
  const s = await serve({
    port,
    async fetch(req) {
      const u = new URL(req.url);
      const p = u.pathname;
      if (p.startsWith("/_expo/") || p.startsWith("/assets/")) return assetResponse(LEARN, p) ?? new Response("沒有這個檔案", { status: 404 });
      if (p === "/manifest.webmanifest") return json({ name: "示範", start_url: "/", display: "standalone" });
      if (hello && !p.startsWith("/api/")) await wait(hello);
      const member = u.searchParams.get("as") === "member" || /as=member/.test(req.headers.get("cookie") ?? "");
      if (p.startsWith("/api/v2/media/demo/")) {
        const f = join(MEDIA, p.slice(19).replace(/\.\./g, ""));
        if (p.endsWith(".mp4")) return ranged(req, f, "video/mp4");
        return assetResponse(MEDIA, p.slice(19)) ?? new Response("沒有這個檔案", { status: 404 });
      }
      if (p.startsWith("/api/v3/session/")) return session(p);
      if (p === "/api/v3/demo/captions") return json(demoCaptions);
      if (p === "/api/v3/reels/feed") return json(demoFeed(u.searchParams.get("tab") ?? "for", Number(u.searchParams.get("cursor") ?? 0), tinyOf, !member, out.tabs));
      if (p === "/api/v3/reels/events") return events.push(...(await req.json()).events), new Response(null, { status: 204 });
      if (p === "/api/v3/like") return json({ on: (await req.json()).on, n: 88 });
      if (p === "/api/v3/follow") return json({ on: (await req.json()).on, n: 1281 });
      if (p === "/api/v3/speed") return speeds.push(...(await req.json()).list), json({ ok: true });
      if (p === "/demo/nas-hang.mp4") return new Promise(() => undefined);
      if (p === "/demo/nas-dead.mp4") return new Response(null, { status: 503 });
      if (p === "/demo/events") return json(events);
      if (p.startsWith("/api/")) return json({ error: { code: "demo", message: "示範伺服器沒有這個功能" } }, 404);
      if (p === "/demo/look") return (worn = { skin: u.searchParams.get("skin") ?? "", files: u.searchParams.get("files") ?? "", ver: u.searchParams.get("ver") ?? "" }), json(worn);
      if (hasNext(p, req.headers)) return new Response(null, { status: 204, headers: marks(assets) });
      const ua = req.headers.get("user-agent") ?? "";
      if (p === "/demo/down") return packed(upgradingPage(), assets);
      if (p === "/demo/offline") return packed(offlinePage(), assets);
      // ?skin=xmas：穿那一款節日佈景看
      const fest = festOf(runsOf(u.searchParams.get("skin") ?? worn.skin), { skins: assets.skins, app: assets.app ?? {}, look: filesOf(assets) }, Date.now());
      const viewer = member ? { id: "m-demo", name: "林示範", avatar: null } : null;
      const boot = { sha: "demo", viewer, unknown: false, front: {}, data: {} };
      const who = member ? "member" : "guest";
      const meta = { title: "寰宇行動大學", url: u.origin + p };
      if (wantsGuide(p, ua, req.headers.get("cookie"))) return packed(guidePage({ meta, assets, fest }), assets, "guide");
      if (p !== "/") return packed(framePage({ who, boot, assets, ua, tab: tabOf(p), meta: { ...meta, title: u.searchParams.get("title") ?? "如何開一場讀書會" }, unread: member ? 3 : 0, fest }), assets, "page", viewer?.id);
      const feed = demoFeed("for", 0, tinyOf, !member, out.tabs);
      const first = u.searchParams.get("first");
      if (first) feed.items.unshift(...feed.items.splice(feed.items.findIndex((e) => e.id === `r-${first}`), 1));
      const only = u.searchParams.get("only"); // ?only=y：只留 YouTube；m＝自己的影片、h＝串流
      if (only) feed.items = feed.items.filter((e) => e.id.startsWith(`r-${only}`));
      // ?nas=dead、hang：自己的影片都當成放在 NAS 上的微信影片，NAS 剛好斷線（馬上失敗、一直沒有回應）
      const nas = u.searchParams.get("nas");
      if (nas) feed.items = feed.items.map((e) => (e.source?.type === "mp4" ? { ...e, target: { kind: "file", id: e.id }, source: { type: "mp4", url: `/demo/nas-${nas}.mp4` } } : e));
      // ?late：YouTube 都從中間播，另外帶開頭那一段備用
      if (u.searchParams.has("late")) feed.items = feed.items.map((e) => (e.source?.type === "yt" ? { ...e, start: e.start + 100, end: e.end + 100, quick: { start: e.start, end: e.end, at: `${e.start}-demo` } } : e));
      // ?exam：順不順的考試（smooth/exam.mjs）：28 支 YouTube，第一支從開頭、其他都從中間播
      if (u.searchParams.has("exam")) {
        const one = feed.items.find((e) => e.source?.type === "yt");
        feed.items = Array.from({ length: 28 }, (_, i) => {
          const start = i ? 200 + i * 37 : 20;
          return { ...one, id: `r-exam-${i}`, title: `第 ${i + 1} 支`, target: { kind: "play", id: `exam-${i}` }, source: { type: "yt", id: `exam-${i}` }, start, end: start + 50, at: `${start}-demo`, ...(i ? { quick: { start: 10 + i, end: 60 + i, at: `${10 + i}-demo` } } : {}) };
        });
        feed.cursor = null;
      }
      const page = reelPage({ feed, who, boot, assets, meta, ua, unread: member ? 3 : 0, fest });
      // 考試考的是「有聲音」的時候順不順（比較難）；EXAM_QUIET=1 改考平常的靜音。
      return packed(u.searchParams.has("exam") && !process.env.EXAM_QUIET ? page.replace(/("hg":\s*\{)/, '$1"loud":true,') : page, assets, "page", viewer?.id);
    },
    assets: { dir: DIST, match: (p) => p.startsWith("/_hg/") || p === "/sw.js" },
  });
  return Object.assign(out, s, { events, speeds, assets });
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--port");
  const s = await startDemo({ port: at > 0 ? Number(process.argv[at + 1]) : 8820, minify: !process.argv.includes("--dev"), app: process.argv.includes("--app") ? "real" : NONE });
  console.log(`短影音示範：${s.url}/ （會員：${s.url}/?as=member）`);
}
