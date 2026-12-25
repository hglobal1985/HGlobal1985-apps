/** 播放器現在擺在哪裡：頁面留給它的那一格、縮在角落（小視窗或小圓球）、鋪滿整個畫面。 */
import { createStore, kv } from "@kit/store";

export type Spot = {
  /** 頁面留給播放器的那一格（網頁版是 HTMLElement）。 */
  el: unknown;
  /** 這一頁是哪一門課：播的是在這門課打開的教材，才放進這一格。 */
  course: string;
  /** 前面沒有頁面可以退時，返回鈕去哪裡。 */
  up: string;
  /** 能改這門課的人，右上角有「編輯」。 */
  edit: string | null;
};
export const spot = createStore<Spot | null>(null);

/** 記住上次縮成哪一種（沒選過就是小圓球）；和舊網站同一個記號，換新版不用重選。 */
const SMALL_KEY = "hglobal:learn:mini-collapsed";
export type Small = "ball" | "mini";
export const small = createStore<Small>(kv.get(SMALL_KEY) === "0" ? "mini" : "ball");
export function setSmall(v: Small): void {
  kv.set(SMALL_KEY, v === "ball" ? "1" : "0");
  small.set(v);
}

/** 自己拖過的位置；沒拖過＝右下角、分頁列上方。 */
const POS_KEY = "hglobal:learn:mini-pos3";
export type Pos = { x: number; y: number };
function readPos(): Pos | null {
  try {
    const v = JSON.parse(kv.get(POS_KEY) ?? "null") as Pos | null;
    return v && Number.isFinite(v.x) && Number.isFinite(v.y) ? { x: v.x, y: v.y } : null;
  } catch {
    return null;
  }
}
export const dragged = createStore<Pos | null>(readPos());
export function setDragged(p: Pos): void {
  kv.set(POS_KEY, JSON.stringify(p));
  dragged.set(p);
}

/** 鋪滿畫面：turn＝手機轉橫自動放大的（轉回來就還原）；mine＝自己按的。 */
export const wide = createStore<"no" | "turn" | "mine">("no");
/** 控制列現在有沒有出現。 */
export const bars = createStore(true);

export const GAP = 8;
export const BALL = 84;
export const MINI_BAR = 34;
export const miniWidth = (w: number): number => Math.round(Math.min(240, Math.max(180, w * 0.55)));
/** 小的那一塊放哪裡：自己拖過的照拖的（不超出畫面），沒拖過的在右下角、分頁列上方。 */
export function smallBox(kind: Small, win: { w: number; h: number }, floor: number, at: Pos | null): { x: number; y: number; w: number; h: number } {
  const w = kind === "ball" ? BALL : miniWidth(win.w);
  const h = kind === "ball" ? BALL : Math.round((w * 9) / 16) + MINI_BAR;
  const fit = (p: Pos): Pos => ({ x: Math.min(win.w - w - GAP, Math.max(GAP, p.x)), y: Math.min(win.h - h - GAP, Math.max(GAP, p.y)) });
  return { ...fit(at ?? { x: win.w - w - 12, y: win.h - floor - h - 12 }), w, h };
}
