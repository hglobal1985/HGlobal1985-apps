/**
 * 「風景款」：三月到十一月的九款共用同一套做法（杜杜龍 2027-01-01 選好設計，一次做九款）。
 * 大的風景先畫好存成圖檔（apps/app/public/skins/<代號>/，由那一款的 art.mjs 產生），手機只要顯示一張圖，不用算幾千個圖形；
 * 會動的只有小東西（花瓣、泡泡、船、海豚…），只用位移、縮放、旋轉、透明度。
 * 一款只要填這一張表（<代號>/spec.ts），大門、首頁、會員卡、聊天室、登入頁…就都有自己的樣子；要更特別的地方再自己寫一份蓋過去。
 */
import { SITES } from "../../shared/src/sites.ts";

/** 可以一直往旁邊接的小圖（主選單上緣、卡片上緣）。 */
export type Tile = { w: number; h: number; src: string };
/** 首頁那張圖上面會動的一個東西。box＝在設計圖上的位置（中間那一塊是 0～358 寬、0～194 高）；圖檔是 act-<name>.webp，沒有 name 就畫 svg。 */
export type Actor = { name?: string; svg?: string; box: readonly [x: number, y: number, w: number, h: number]; move: string; secs?: number; late?: number };
/** 一個音：和 packages/kit 的 SoundNote 一樣（伺服器也會讀這個檔，不能引用畫面那邊的型別）。 */
type Note = { from: number; to?: number; at?: number; len: number; type?: "sine" | "triangle" | "square" | "sawtooth"; gain?: number };
/** 首頁那張圖可以按的地方：唸給看不見的人聽的名字、位置、聲音、灑什麼。 */
export type Toy = { label: string; box: readonly [x: number, y: number, w: number, h: number]; sound: readonly Note[]; act: "burst" | "rain" | "jump"; /** jump：哪一個會動的東西跳一下。 */ who?: number };
export type Scenic = {
  id: string;
  /** 大門的標題，也是首頁那張圖左上角的字。 */
  title: string;
  /** 圖檔換過就加 1：手機會記住舊的很久。 */
  v: number;
  /** 大門標題的顏色和四周的影子。 */
  ink: string;
  shade: string;
  /** 平板、電腦的大門，圖下面接著的地面顏色。 */
  ground: string;
  /** 首頁標題小牌子的底色、字。 */
  tag: readonly [back: string, ink: string];
  /** 這一款的小東西（花瓣、葉子、泡泡…），至少三種：飄的、按按鈕濺出來的、慶祝灑的都用它。 */
  bits: readonly string[];
  /** 全螢幕淡淡的小動畫：往下飄、往上飄、原地一閃一閃；幾個（手機）、多大、白天和晚上多淡。use＝只用哪幾種小東西。 */
  air: { way: "fall" | "rise" | "glow"; n: number; size: readonly [number, number]; day: number; night: number; secs?: number; use?: readonly number[] };
  /** 主選單上緣、「今天三件事」上緣。 */
  lace: Tile;
  hang: Tile;
  /** 掛在選到的那一顆旁邊。 */
  pin: string;
  /** 課程路線：走到哪裡、終點。 */
  walker: string;
  goal: string;
  /** 播放器進度條、頭像旁邊的小東西。 */
  bar: string;
  badge: string;
  /** 小樹卡的圖（plot.webp）本身就是晚上的：淺色深色都用它、上面壓白字。不寫＝淺色放圖，深色放 deep。 */
  nightPlot?: true;
  /** 聊天室的底：上、下。 */
  chat: { light: readonly [string, string]; dark: readonly [string, string] };
  /** 整頁換底的地方（短影音的四格、標題卡）；上面壓白字，要夠深。 */
  deep: string;
  actors?: readonly Actor[];
  toys: readonly Toy[];
};

/** 這一款的圖檔。 */
export const art = (x: Pick<Scenic, "id" | "v">, name: string): string => `/skins/${x.id}/${name}.webp?v=${x.v}`;
/** 會員中心的登入頁在別的網域，要寫完整的網址。 */
export const artFar = (x: Pick<Scenic, "id" | "v">, name: string): string => SITES.learn + art(x, name);
/** 一小塊向量圖變成可以重複鋪的背景。 */
export const tile = (w: number, h: number, body: string): Tile => ({ w, h, src: `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${body}</svg>`)}` });
/** 小圖放進樣式裡。 */
export const inCss = (svg: string): string => `url("data:image/svg+xml,${svg.replace(/ (?:style|class|data-x)="[^"]*"/g, "").replace(/[%#<>"]/g, encodeURIComponent)}")`;
/** 首頁那張圖的高度（伺服器先畫的也是這麼高，打開才不會跳）。 */
export const HOME_H = 196;
/** 設計圖中間那一塊的正中央。 */
export const MID = 179;
/** 看起來隨意、但每次都一樣的數字（0～1）。 */
export const luck = (i: number, k = 12.9898): number => {
  const x = Math.sin((i + 1) * k) * 43758.5453;
  return x - Math.floor(x);
};
/** 首頁的植物（plant.webp，和平常的小樹一樣寬 100、高 122）長到第幾階：放多大。 */
export const GROW = [0.42, 0.54, 0.66, 0.78, 0.89, 1] as const;
export const grow = (stage: number): number => GROW[Math.min(GROW.length - 1, Math.max(0, stage))]!;
/** 伺服器先畫的首頁用的那一棵。 */
export const scenicTree = (x: Scenic) => (stage: number): string => `<svg class="xt" viewBox="0 0 100 122"><image href="${art(x, "plant")}" width="100" height="122" transform="translate(${50 * (1 - grow(stage))} ${122 * (1 - grow(stage))}) scale(${grow(stage)})"/></svg>`;
