/** 本機用的假 YouTube、假乾淨世界、假網頁：貼網址、匯入都可以試，不會真的連出去。每個編號固定回同一份資料。 */
import type { Outside } from "./outside.ts";

const TALKS = ["王示範－夢想從這裡開始", "林示範－團隊的力量", "陳範例－一個決定改變人生", "產品示範：廚房好幫手", "李範例－從零到白金", "新人第一課：認識寰宇", "張示範－不放棄的理由", "營養保健專題（上）", "營養保健專題（下）", "年終表揚大會精華"];
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
const page = (title: string) => new Response(`<!doctype html><html><head><title>${title}</title><meta property="og:title" content="${title}"></head><body></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
/** 編號 → 固定的號碼。 */
const num = (id: string): number => [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7);
const iso = (sec: number) => `PT${Math.floor(sec / 3600) ? `${Math.floor(sec / 3600)}H` : ""}${Math.floor(sec / 60) % 60}M${sec % 60}S`;
const day = (id: string) => new Date(Date.UTC(2026, num(id) % 12, 1 + (num(id) % 27), 4)).toISOString();
const titleOf = (id: string) => TALKS[num(id) % TALKS.length]!;
const secondsOf = (id: string) => (num(id) % 5 === 0 ? 45 : 300 + (num(id) % 3300));
const video = (id: string) => ({
  id,
  snippet: { title: titleOf(id), publishedAt: day(id), channelTitle: "示範頻道", description: "" },
  contentDetails: { duration: iso(secondsOf(id)) },
  status: { embeddable: true, privacyStatus: "public" },
  player: num(id) % 5 === 0 ? { embedWidth: "405", embedHeight: "720" } : { embedWidth: "1280", embedHeight: "720" },
});
/** 示範播放清單裡的影片。 */
const listOf = (list: string, n = 14) => Array.from({ length: n }, (_, i) => `${list.replace(/[^A-Za-z0-9]/g, "").slice(-6).padStart(6, "x")}v${String(i + 1).padStart(4, "0")}`);
const GJ = "1000000000000000000000000";

export function demoMedia(o: Outside): Record<string, string> {
  o.on(({ url }) => {
    const q = url.searchParams;
    if (url.hostname === "www.googleapis.com" && url.pathname.startsWith("/youtube/v3/")) {
      const what = url.pathname.split("/").pop();
      if (what === "videos") return json({ items: (q.get("id") ?? "").split(",").filter((x) => !x.startsWith("gone")).map(video) });
      if (what === "playlists") return json({ items: (q.get("id") ?? "PLdemo0001,PLdemo0002").split(",").map((id) => ({ id, snippet: { title: `示範播放清單 ${id.slice(-2)}`, publishedAt: day(id) }, contentDetails: { itemCount: 14 } })) });
      if (what === "playlistItems") return json({ items: listOf(q.get("playlistId") ?? "").map((id, i) => ({ snippet: { title: titleOf(id), position: i, resourceId: { videoId: id }, publishedAt: day(id) }, contentDetails: { videoId: id, videoPublishedAt: day(id) }, status: { privacyStatus: "public" } })) });
      if (what === "channels") return json({ items: [{ id: q.get("id") ?? "UCdemo", snippet: { title: "示範頻道" }, contentDetails: { relatedPlaylists: { uploads: "UUdemo0000" } } }] });
    }
    if (url.hostname === "www.googleapis.com" && url.pathname === "/drive/v3/files") {
      const into = /'([\w-]+)' in parents/.exec(q.get("q") ?? "")?.[1] ?? "";
      const file = (n: number, name: string, mimeType: string) => ({ id: `demoDriveFile${String(n).padStart(4, "0")}`, name, mimeType, createdTime: `2026-${String((n % 12) + 1).padStart(2, "0")}-05T03:00:00Z`, size: String(n * 200_000 + 90_000) });
      // 三層：最外層 → 以前的 → 更早的；另外一個是共用沒有開放的。
      const docx = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
      const pptx = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
      const dir = (id: string, name: string) => ({ id, name, mimeType: "application/vnd.google-apps.folder" });
      if (into === "demoSubFolder09") return new Response("{}", { status: 404 });
      const files =
        into === "demoSubFolder02"
          ? [file(23, "第一版的講義.docx", docx), file(24, "第一版的簡報.pptx", pptx)]
          : into.startsWith("demoSubFolder")
            ? [file(21, "舊的講義.docx", docx), file(22, "舊的簡報.pptx", pptx), dir("demoSubFolder02", "更早的")]
            : [file(11, "202611 線上溝通會（淨熱組／公益）.pdf", "application/pdf"), file(12, "202612 線上溝通會（悅齡）.pdf", "application/pdf"), file(9, "新朋友介紹.pptx", pptx), file(7, "2026-11-17｜公告內容｜保養系列講義下載", "application/vnd.google-apps.document"), file(6, "產品介紹.pptx", pptx), dir("demoSubFolder01", "以前的"), dir("demoSubFolder09", "沒有開放的")];
      return json({ files });
    }
    if (url.hostname === "www.googleapis.com" && url.pathname.startsWith("/drive/v3/files/")) {
      const n = Number(/demoDriveFile0*(\d+)/.exec(url.pathname)?.[1] ?? 0);
      if (!n) return json({ name: "示範雲端資料夾" });
      // 7 是 Google 文件；12 擁有者不給下載；其他的是一般檔案。
      if (q.get("alt") === "media") return new Response(`示範檔案 ${n}`, { headers: { "content-type": "application/pdf" } });
      const mimeType = n === 7 ? "application/vnd.google-apps.document" : [6, 9].includes(n) ? "application/vnd.openxmlformats-officedocument.presentationml.presentation" : "application/pdf";
      return json({ name: `示範檔案${n}`, mimeType, ...(n === 7 ? {} : { size: String(n * 200_000 + 90_000) }), capabilities: { canDownload: n !== 12 } });
    }
    if (url.hostname === "docs.google.com" && url.pathname.endsWith("/export")) return new Response("示範文件", { headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" } });
    if (url.hostname === "gw.ganjingworld.com" && url.pathname.endsWith("/content/query"))
      return json({ data: { list: (q.get("ids") ?? "").split(",").map((id) => ({ id, title: titleOf(id), duration: secondsOf(id), mode: "ready", created_at: Date.parse(day(id)), extra: { width: 1280, height: 720 }, video_url: `https://demo.cloudokyo.cloud/${id}/master.m3u8`, poster_url: `https://demo.cloudokyo.cloud/${id}/poster.jpg` })) } });
    if (url.hostname === "gw.ganjingworld.com" && url.pathname.endsWith("/playlist/detail")) return json({ data: { name: "示範乾淨世界清單", data: { v1: Array.from({ length: 8 }, (_, i) => String(BigInt(GJ) + BigInt(i + 1))) } } });
    if (url.hostname === "files.example.com") return new Response(`<html><head><title>示範公開文件</title></head><body><a href="/a/${encodeURIComponent("112年度報告_20260211185509.pdf")}">112年度報告_20260211185509.pdf</a><a href="/b.pptx" title="簡介.pptx(另開)">下載</a><a href="/c.docx">說明.docx</a></body></html>`, { headers: { "content-type": "text/html; charset=utf-8" } });
    if (url.hostname.endsWith("example.com")) return page("示範網頁：給新朋友的一封信");
    if (url.hostname.endsWith("canva.com") || url.hostname === "docs.google.com") return page("示範簡報");
    return null;
  });
  return { YOUTUBE_API_KEY: "demo", GOOGLE_DRIVE_API_KEY: "demo", GOOGLE_CLIENT_ID: "demo", GOOGLE_PICKER_API_KEY: "demo", GOOGLE_PROJECT_NUMBER: "1", CATCHER_API_KEY: "demo", RAPIDAPI_KEY: "demo" };
}
