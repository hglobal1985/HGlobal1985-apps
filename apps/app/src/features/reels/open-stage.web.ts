/**
 * 拿到短影音舞台（apps/app/stage）。
 * 一打開就是短影音：伺服器已經畫好，直接用。先開在別的分頁：這裡下載舞台和第一批，先畫好藏著，按過去就有畫面。
 */
import { api } from "@kit/data";
import { sessionStore, type Session } from "@kit/session";
import type { ReelFeed, ReelMe, ReelStage } from "@shared/stage.ts";
import type { StageBoot } from "../../../stage/run/boot.ts";
import { tellSw } from "../../../stage/run/offline.ts";
import { DATA, H, NEXT, PAGE_KEY } from "../../../sw/names.ts";

export const stageNow = (): ReelStage | null => window.__stage ?? null;
/** 這次打開網站的第一頁就是短影音（伺服器畫的，連底部的分頁列都有）。 */
export const drawnFirst = !!document.getElementById("stage");
export const meOf = ({ viewer }: Session): ReelMe | null => (viewer ? { id: viewer.id, name: viewer.name, avatar: viewer.avatar } : null);
export const whoOf = ({ state, viewer }: Session): StageBoot["who"] => (state === "unsure" ? (viewer ? "member" : "unknown") : state);

let going: Promise<ReelStage> | null = null;
export function openStage(): Promise<ReelStage> {
  const had = stageNow();
  if (had) return Promise.resolve(had);
  return (going ??= make().catch((e: unknown) => {
    going = null; // 沒網路時失敗了，下次再試
    throw e;
  }));
}
async function make(): Promise<ReelStage> {
  const hg = window.__HG;
  if (!hg?.stage) throw new Error("網頁裡沒有短影音舞台的網址");
  const who = sessionStore.get();
  // 抓不到第一批沒關係：舞台自己會說清楚、自己再試。
  const [feed] = await Promise.all([kept(who.viewer?.id ?? "-").then((f) => f ?? api<ReelFeed>("GET", "/reels/feed?tab=for").catch(() => null)), script(hg.stage)]);
  // app 給空的：App 已經在跑了，不用請舞台載入。
  return window.__mountStage!({ ...hg, feed, who: whoOf(who), me: meOf(who), app: { js: [], css: [] } }, true);
}
/** 離線程式已經替下一次準備好的那一批（封面、影片的開頭都在手機裡了）：先用它，按過去馬上就播。 */
async function kept(id: string): Promise<ReelFeed | null> {
  try {
    const r = await caches.match(PAGE_KEY, { cacheName: NEXT });
    if (!r || r.headers.get(H.who) !== id || Number(r.headers.get(H.until)) < Date.now() + 600_000) return null;
    const data = (await r.text()).split(DATA)[1] ?? "";
    fromKept = true;
    return (JSON.parse(data.slice(0, data.indexOf("</script>"))) as { hg: StageBoot }).hg.feed;
  } catch {
    return null;
  }
}
let fromKept = false;
/** 真的看到了：請離線程式再準備新的一批。 */
export function seen(): void {
  if (fromKept) tellSw({ hg: "took" });
  fromKept = false;
}
const script = (src: string): Promise<void> =>
  window.__mountStage
    ? Promise.resolve()
    : new Promise((ok, no) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = () => ok();
        s.onerror = () => (s.remove(), no(new Error("短影音下載不到")));
        document.head.append(s);
      });
