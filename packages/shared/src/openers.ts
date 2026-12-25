/**
 * 開場短影音：找課的每一張大卡（系列、品牌）放幾支代表短片，會員一打開就播。
 * 短片在管理者自己的手機或電腦上剪好才上傳，原本的影片不會上傳。
 */
import type { Pic } from "./content.ts";
import type { CourseHead } from "./gate.ts";

/** 一張大卡最多幾支、一支幾秒。 */
export const OPENER_MAX = 5;
export const OPENER_SECONDS = 50;
/** 本來就這麼短的影片不用再挑，整支都放。 */
export const OPENER_WHOLE = 60;
/** 剪好的短片最大多少（正常大約 10 MB）。 */
export const OPENER_BYTES = 40 * 1024 * 1024;
/** 短邊幾點、一秒多少位元、隔幾秒一張完整的畫面（手機才能馬上播、拖了馬上動）。 */
export const OPENER_VIDEO = { side: 720, bits: 1_500_000, fps: 30, keyEvery: 1 } as const;
/** 封面圖多寬。 */
export const OPENER_COVER = 540;

export type OpenerKind = "series" | "brand";
export type OpenerClip = { id: string; title: string; src: string; pic: string | null; seconds: number; ratio: number | null; bytes: number; hidden: boolean; source: string; at: string };
export type OpenerCard = { kind: OpenerKind; id: string; name: string; head: CourseHead; path: string; pic: Pic | null; logo: boolean; clips: OpenerClip[] };
export type OpenerBoard = { items: OpenerCard[] };
/** 上傳好的兩個檔案，加上在瀏覽器裡量到的長度和大小。swap＝換掉哪一支。 */
export type OpenerNew = { kind: OpenerKind; target: string; title: string; file: string; cover: string; seconds: number; width: number; height: number; source: string; swap?: string };

export const openerRoom = (x: OpenerCard): number => Math.max(0, OPENER_MAX - x.clips.length);
/** 「還可以放 2 支」「放好了」「還沒放」。 */
export const openerSay = (n: number): string => (n >= OPENER_MAX ? "放好了" : n ? `還可以放 ${OPENER_MAX - n} 支` : "還沒放");
/** 每個月放在雲端空間大約多少錢（1 GB 每月 0.015 美元，1 美元算 32 元）。 */
export const openerCost = (bytes: number): string => {
  const ntd = (bytes / 1e9) * 0.015 * 32;
  return bytes === 0 ? "0 元" : ntd < 1 ? "不到 1 元" : `約 ${Math.round(ntd)} 元`;
};

/** 自動挑一段：先挑正中間；隨機＝避開頭尾（片頭、片尾名單）和現在這一段。 */
export const openerMiddle = (long: number): number => (long <= OPENER_WHOLE ? 0 : Math.round((long - OPENER_SECONDS) / 2));
export function openerRandom(long: number, now: number, rand: () => number = Math.random): number {
  const last = long - OPENER_SECONDS;
  if (last <= 0) return 0;
  const edge = Math.min(last * 0.08, 120);
  const span = last - edge * 2;
  // 影片不長時，隨便挑都會和現在這一段重疊：至少要差 5 秒。
  const far = Math.min(OPENER_SECONDS, Math.max(5, span / 3));
  for (let i = 0; i < 12; i++) {
    const at = Math.round(edge + rand() * span);
    if (Math.abs(at - now) >= far) return at;
  }
  return Math.round(now > last / 2 ? edge : last - edge);
}
/** 這一段從第幾秒到第幾秒。 */
export const openerEnd = (long: number, start: number): number => (long <= OPENER_WHOLE ? long : Math.min(long, start + OPENER_SECONDS));
/** 縮成短邊 720：寬高都要是偶數，影片才存得起來。 */
export function openerSize(w: number, h: number): { width: number; height: number } {
  const k = Math.min(1, OPENER_VIDEO.side / Math.min(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}
