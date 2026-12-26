/**
 * 開場短影音：找課的每一張大卡（系列、品牌）放幾支代表短片，會員一打開就播。
 * 選好影片就自動隨機截 50 秒，在管理者自己的手機或電腦上剪好才上傳，原本的影片不會上傳。
 */
import type { Pic } from "./content.ts";
import type { CourseHead } from "./gate.ts";

/** 一張大卡最多幾支、一支幾秒。 */
export const OPENER_MAX = 10;
export const OPENER_SECONDS = 50;
/** 本來就這麼短的影片（60 秒以內）不剪，整支都放。 */
export const OPENER_WHOLE = 60;
/** 存成 60 秒的影片，量出來常常多零點幾秒：不可以因為這樣就被當成長影片剪掉頭尾。 */
export const openerWhole = (long: number): boolean => long < OPENER_WHOLE + 1;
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
/** 每個月放在雲端空間大約多少錢（2027 年起 1 GB 每月 0.0185 美元，1 美元算 32 元）；會員看的時候不收流量費。 */
export const openerCost = (bytes: number): string => {
  const ntd = (bytes / 1e9) * 0.0185 * 32;
  return bytes === 0 ? "0 元" : ntd < 1 ? "不到 1 元" : `約 ${Math.round(ntd)} 元`;
};

/** 隨機到的位置前後幾秒裡找安靜的地方；聲音每幾秒量一次大小。 */
export const OPENER_HUSH = { near: 4, step: 0.05 } as const;
/** 同一支影片的兩段，開頭至少差這麼多才不會重疊：找安靜的地方時，每一段還會再前後移幾秒。 */
const AWAY = OPENER_SECONDS + OPENER_HUSH.near + 0.5;
const tenth = (n: number): number => Math.round(n * 10) / 10;
type Span = [from: number, to: number];
/** 可以從哪幾秒開始：避開頭尾（片頭、片尾名單），也避開同一支影片的另一段（other）。 */
function spansOf(long: number, other?: number): Span[] {
  const last = long - OPENER_SECONDS;
  const edge = Math.min(last * 0.08, 120);
  const cut = ([a, z]: Span): Span[] => (other === undefined ? [[a, z]] : ([[a, Math.min(z, other - AWAY)], [Math.max(a, other + AWAY), z]] as Span[]).filter(([x, y]) => y >= x));
  const good = cut([edge, last - edge]);
  // 影片太短、另一段又在中間：只好用到頭尾。
  return good.length ? good : cut([0, last]);
}
/** 隨機換一段：和現在這一段（now）不一樣，和同一支影片的另一段（other）不重疊；換不了就留在原地。 */
export function openerRandom(long: number, { now = -Infinity, other, rand = Math.random }: { now?: number; other?: number; rand?: () => number } = {}): number {
  if (long <= OPENER_SECONDS) return 0;
  const spans = spansOf(long, other);
  const all = spans.reduce((n, [a, z]) => n + z - a, 0);
  if (!spans.length) return Math.max(0, now);
  const pick = (): number => {
    let r = rand() * all;
    for (const [a, z] of spans) {
      if (r <= z - a) return tenth(a + r);
      r -= z - a;
    }
    return tenth(spans.at(-1)![1]);
  };
  // 影片不長時，隨便挑都會和現在這一段重疊：至少要差 5 秒。
  const far = Math.min(OPENER_SECONDS, Math.max(5, all / 3));
  for (let i = 0; i < 12; i++) {
    const at = pick();
    if (Math.abs(at - now) >= far) return at;
  }
  // 一直抽到差不多的地方：換到離現在最遠的那一頭。
  return tenth(spans.flat().reduce((a, z) => (Math.abs(z - now) > Math.abs(a - now) ? z : a)));
}
/** 一支影片自動截幾段。 */
export const OPENER_PARTS = 2;
/**
 * 一支影片從哪幾秒開始截：兩段不重疊、一段在前面一段在後面；放不下兩段的（大約 2 分鐘以內）、這張大卡只剩一格的只截一段；60 秒以內整支放。
 */
export function openerStarts(long: number, room: number = OPENER_PARTS, rand: () => number = Math.random): number[] {
  if (openerWhole(long)) return [0];
  const [[a, z]] = spansOf(long) as [Span];
  const spare = z - a - AWAY - OPENER_HUSH.near;
  if (room < OPENER_PARTS || spare < 0) return [openerRandom(long, { rand })];
  // 前面那一段落在前四成、後面那一段落在後四成：離得夠遠，每次又不一樣。
  return [tenth(a + rand() * spare * 0.4), tenth(z - rand() * spare * 0.4)];
}
/** 這兩段會不會重疊。 */
export const openerClash = (a: number, b: number): boolean => Math.abs(a - b) < OPENER_SECONDS;
/** 從哪支影片截的：放的時候 source 寫成「檔名（從 1:12 開始）」，拿掉最後那一段就是檔名；同一張大卡裡檔名一樣＝同一支影片。 */
export const openerVideo = (source: string): string => source.replace(/（[^（）]*）$/, "").trim();
/**
 * 從哪裡開始，才不會從一句話中間開始：在附近找一小段（0.3 秒）安靜的，從它中間開始。
 * loud＝從第 from 秒起，每 0.05 秒的聲音大小。整段都有音樂（沒有明顯比較安靜的地方）、整段都沒聲音：照原本的位置。
 */
export function openerQuiet(at: number, from: number, loud: readonly number[]): number {
  const wide = Math.round(0.3 / OPENER_HUSH.step);
  const spots = loud.slice(0, Math.max(0, loud.length - wide + 1)).map((_, i) => ({ at: from + (i + wide / 2) * OPENER_HUSH.step, level: loud.slice(i, i + wide).reduce((n, x) => n + x, 0) / wide }));
  // 講話時大約多大聲：四分之三的時間都比它小聲，不會被一聲咳嗽帶偏。
  const voice = [...loud].sort((a, z) => a - z)[Math.floor(loud.length * 0.75)] ?? 0;
  const least = Math.min(...spots.map((x) => x.level));
  if (voice < 0.002 || least > voice * 0.3) return at;
  // 差不多安靜的有好幾個：挑離原本位置最近的。
  const calm = spots.filter((x) => x.level <= Math.max(least * 1.5, voice * 0.06));
  return Math.round(calm.reduce((a, z) => (Math.abs(z.at - at) < Math.abs(a.at - at) ? z : a)).at * 100) / 100;
}
/** 這一段從第幾秒到第幾秒。 */
export const openerEnd = (long: number, start: number): number => (openerWhole(long) ? long : Math.min(long, start + OPENER_SECONDS));
/** 縮成短邊 720：寬高都要是偶數，影片才存得起來。 */
export function openerSize(w: number, h: number): { width: number; height: number } {
  const k = Math.min(1, OPENER_VIDEO.side / Math.min(w, h));
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(w), height: even(h) };
}
