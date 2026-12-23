import type { ReelItem } from "@/api/client";

/**
 * 短影音看到哪裡（杜杜龍 2026-12-23「來回進出短影音，要回到剛才那一支」）：
 * 這一頁被整個收掉、又重新打開時（例如從分享連結的課程頁進來、按上一頁回去、再進來），直接放回剛才的清單、停在剛才那一支、同一秒，
 * 不重新推薦、不重抓。只放在記憶體：重新整理網頁或換人登入就沒有了；超過 4 小時不用（Mux 試看網址 6 小時到期）。
 */
export type ReelRow = { item: ReelItem; key: string };
type Memory = { who: string; at: number; list: ReelRow[]; active: number; sec: number; cursor: string | null; round: number; seen: Set<string>; grid: { edm: number; picks: number; promo: number } };
const MAX_MS = 4 * 3600_000;
let mem: Memory | null = null;

export function keepReels(m: Omit<Memory, "at">): void {
  if (m.list.length) mem = { ...m, at: Date.now() };
}
/** 同一支播到第幾秒（播放中一直更新，只改數字）。 */
export function keepSec(sec: number): void {
  if (mem) mem.sec = sec;
}
export function keptReels(who: string): Memory | null {
  return mem && mem.who === who && Date.now() - mem.at < MAX_MS ? mem : null;
}
