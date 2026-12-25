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
    if (url.hostname === "gw.ganjingworld.com" && url.pathname.endsWith("/content/query"))
      return json({ data: { list: (q.get("ids") ?? "").split(",").map((id) => ({ id, title: titleOf(id), duration: secondsOf(id), mode: "ready", created_at: Date.parse(day(id)), extra: { width: 1280, height: 720 }, video_url: `https://demo.cloudokyo.cloud/${id}/master.m3u8`, poster_url: `https://demo.cloudokyo.cloud/${id}/poster.jpg` })) } });
    if (url.hostname === "gw.ganjingworld.com" && url.pathname.endsWith("/playlist/detail")) return json({ data: { name: "示範乾淨世界清單", data: { v1: Array.from({ length: 8 }, (_, i) => String(BigInt(GJ) + BigInt(i + 1))) } } });
    if (url.hostname.endsWith("example.com")) return page("示範網頁：給新朋友的一封信");
    if (url.hostname.endsWith("canva.com") || url.hostname === "docs.google.com") return page("示範簡報");
    return null;
  });
  return { YOUTUBE_API_KEY: "demo" };
}
