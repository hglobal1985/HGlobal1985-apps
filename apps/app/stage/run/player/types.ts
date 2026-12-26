import type { Reel } from "../../../../../packages/shared/src/stage.ts";

/** 來不及了：改播這支影片開頭的那一段（YouTube 從中間開始要等 2 秒多，從開頭 0.9 秒）。已經動過的沒有備用的，不會換。 */
export function hurry(r: Reel): boolean {
  if (!r.quick) return false;
  Object.assign(r, r.quick);
  delete r.quick;
  return true;
}

/** 他滑到了，影片才載了這麼久以內，改播開頭那一段比較快。剛開好的播放器從中間播特別久（4.5 秒），晚一點還是值得換。 */
export const hurryIn = (newborn: boolean): number => (newborn ? 2500 : 1200);

/** 一個播放器。全部的秒數都是「這一段裡的第幾秒」，從 0 開始。 */
export type Player = {
  readonly kind: "yt" | "video";
  readonly box: HTMLElement;
  reel: Reel | null;
  /** 放進哪一支。play＝馬上播；不播的先載好、停在起點等著。sec＝從這一段的第幾秒開始。 */
  load(r: Reel, play: boolean, sec?: number): void;
  play(): void;
  pause(): void;
  /** 他滑走了：停住。還在找影片的讓它找完，找到了自己會停著等，滑回來就能播。 */
  park(): void;
  /** 還沒輪到它，先在後面靜音動起來（手指開始往它那邊滑）；false＝沒有要換，再停住。 */
  roll(on: boolean): void;
  /** 停在那裡等很久了：靜音動一下再停住，確定它還活著；不動的趁還沒輪到它，在後面重新載。 */
  beat(): void;
  seek(sec: number): void;
  rate(x: number): void;
  /** 要不要有聲音。 */
  sound(on: boolean): void;
  /** 使用者剛剛點了一下：趁這一刻向瀏覽器要「可以出聲音」的許可。 */
  bless(): void;
  /** 拿到許可了（只有 iPhone、iPad 要）。沒拿到的只能靜音播。 */
  may(): boolean;
  /** 有回應了：這時候點一下，拿得到許可。 */
  awake(): boolean;
  /** 他在看，可是沒在動：這時候點一下是叫它播，不是暫停。 */
  stuck(): boolean;
  /** 停著不動：再叫它播一次（第幾次）。 */
  nudge(n: number): void;
  /** 整個重來，從目前這一秒接著播。 */
  rebuild(): void;
  /** 載好了，說播就播得出來。 */
  ready(): boolean;
  /** 不只說好了，真的動過：可以排到前面先播。 */
  proven(): boolean;
  /** 資料剛剛到，馬上就會動。 */
  coming(): boolean;
  /** 已經先載了好幾秒：網路夠快。 */
  rich(): boolean;
  /** 目前第幾秒。 */
  sec(): number;
  /** 停住並放掉下載（換人登入、離開很久）。 */
  drop(): void;
};

/** 播放器有事就告訴外面。 */
export type Report = {
  /** 有回應了（還活著）。 */
  heard(p: Player): void;
  /** 在等資料（true）／又有了（false）。 */
  wait(p: Player, on: boolean): void;
  /** 換片、重來，還沒有新的畫面：封面先蓋回去。 */
  bare(p: Player): void;
  /** 畫面真的動了。 */
  go(p: Player): void;
  /** YouTube 剛開始播（換支、重播、恢復）：正中間會冒出它自己的暫停圖示。 */
  icon(p: Player): void;
  /** 預先載好、停在起點了。 */
  ready(p: Player): void;
  tick(p: Player, sec: number): void;
  /** 播完一輪。回傳 true＝外面換下一支了，這一支停住就好；false＝從頭再播。 */
  lap(p: Player): boolean;
  /** 一直重播、不會自己換下一支嗎（可以交給瀏覽器無縫重播）。 */
  forever(): boolean;
  /** 連靜音都不准自己播（iPhone 低耗電模式）。 */
  denied(p: Player): void;
  /** 不准有聲音，已經改成靜音繼續播。 */
  hushed(p: Player): void;
  /** 這支影片壞了、被拿掉了。 */
  dead(p: Player, why: string): void;
  /** 影片實際的寬高比。 */
  shape(p: Player, ratio: number): void;
};
