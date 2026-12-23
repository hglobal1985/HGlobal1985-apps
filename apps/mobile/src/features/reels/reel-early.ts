import { Platform } from "react-native";
import { api, type ReelFeed, type ReelItem } from "@/api/client";
import { BOOT_SUB } from "@/lib/boot-sub";

/**
 * 短影音「還沒打開就先準備好」的部分（規則見 docs/rules/reels-home.md）；從 reels-screen.tsx 拆出來，
 * 讓別的頁面也能先準備（reelsAhead），不必載入整個短影音頁。
 */

/**
 * 秒開快取：每位使用者記接下來還沒看的幾支。只在網頁版。
 * 期限（杜杜龍 2026-12-22 再優化）：Mux 試看網址 6 小時到期，超過 4 小時不用；YouTube 沒有到期問題，留 7 天——以前一律 4 小時，隔天打開又要等。
 */
export const SNAP_N = 4;
const SNAP_MAX_MS = { mux: 4 * 3600_000, youtube: 7 * 86400_000 };
const snapKey = (sub: string) => `hg-reels-snap:${sub || "guest"}`;
type ReelSnap = { at: number; ats?: number[]; items: ReelItem[] };
export function readSnap(sub: string): { ats: number[]; items: ReelItem[] } | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;
  try {
    const v = JSON.parse(localStorage.getItem(snapKey(sub)) ?? "null") as ReelSnap | null;
    const ok = (v?.items ?? []).map((it, i) => ({ it, at: v!.ats?.[i] ?? v!.at })).filter((x) => Date.now() - x.at < (x.it.media === "youtube" ? SNAP_MAX_MS.youtube : SNAP_MAX_MS.mux));
    return ok.length ? { ats: ok.map((x) => x.at), items: ok.map((x) => x.it) } : null;
  } catch {
    return null;
  }
}
/** 每支是什麼時候從伺服器拿到的（期限從那時起算）。 */
export const fetchedAt = new Map<string, number>();
export function writeSnap(sub: string, items: ReelItem[]): void {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return;
  try {
    const ats = items.map((it) => fetchedAt.get(it.id) ?? Date.now());
    localStorage.setItem(snapKey(sub), JSON.stringify({ at: Math.min(...ats), ats, items } satisfies ReelSnap));
  } catch {
    /* 空間不夠就不記 */
  }
}

/**
 * 開站就先抓短影音第一批（杜杜龍 2026-12-22 嫌第一次進短影音的瓢蟲要等約 3 秒）：
 * 網頁開頭的小程式（apps/launch/scripts/reel0.js）在 App 程式下載的同時就先問了（window.__hgFeed，杜杜龍 2026-12-23），這裡接手；
 * 它沒問（登入憑證要換新、檢視身份）或沒問到，就由這裡問。首頁畫面第一次要資料時直接拿這一個。
 * 只在網頁版、直接打開首頁（不是分享連結）時才先抓；請求帶的就是目前的登入憑證，換人登入時照常重抓。
 */
export const BOOT_HOME = Platform.OS === "web" && typeof window !== "undefined" && window.location.pathname === "/" && !/[?&](reel|lesson|rp|c|at)=/.test(window.location.search);
let earlyFeed: Promise<ReelFeed> | null = null;
if (BOOT_HOME) {
  const w = window as { __hgFeed?: Promise<ReelFeed | null> };
  const ask = () => api<ReelFeed>("GET", "/reels/feed");
  earlyFeed = w.__hgFeed ? w.__hgFeed.catch(() => null).then((r) => (r?.items ? r : ask())) : ask();
  w.__hgFeed = undefined;
  earlyFeed.catch(() => undefined);
}
export function takeEarlyFeed(): Promise<ReelFeed> | null {
  const p = earlyFeed;
  earlyFeed = null;
  return p;
}

/**
 * 從別的頁面打開 App（例如課程連結、「我」）而且這台裝置還沒有秒開快取：空下來時先問第一批、放進秒開快取，
 * 之後第一次按「短影音」就直接播，不用等推薦（杜杜龍 2026-12-23）。已經有快取的不問，不多花伺服器。
 */
export function reelsAhead(): void {
  if (BOOT_HOME || Platform.OS !== "web" || readSnap(BOOT_SUB)) return;
  void api<ReelFeed>("GET", "/reels/feed")
    .then((r) => {
      if (readSnap(BOOT_SUB) || !r.items.length) return; // 這段時間已經進過短影音
      for (const it of r.items) fetchedAt.set(it.id, Date.now());
      writeSnap(BOOT_SUB, r.items.slice(0, SNAP_N));
    })
    .catch(() => undefined);
}
