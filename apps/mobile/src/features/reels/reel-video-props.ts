import type { MutableRefObject } from "react";

/**
 * 影片沒有自己動起來、要使用者點一下：
 * - "tap"：點我們的畫面就能播（Mux）。
 * - "through"：YouTube 有回應但停著（iPhone 低耗電模式不准自動播放）——點擊要「直接點到 YouTube」才算數，外面要讓中間那塊穿過去。
 * - "again"：一直連不上，點了整個重來。
 */
export type ReelAsk = "tap" | "through" | "again";

export type ReelVideoProps = {
  kind: "youtube" | "mux";
  videoId?: string | null;
  src?: string | null;
  start: number;
  end: number;
  /** 從這一段的第幾秒開始（回到剛才那一支、重建播放器時接著播；只看第一次給的值）。 */
  from?: number;
  /** Mux 網址已經是剪好的這一段（時間從 0 開始）。 */
  clipped?: boolean;
  muted: boolean;
  /** true＝畫面上這一支，要播；false＝預熱（先載入、停在起點、不出聲）。 */
  active: boolean;
  /** 播放位置：這一段播到第幾秒、這一段共幾秒、影片本身的秒數（字幕用）。 */
  onProgress?: (sec: number, len: number, abs: number) => void;
  onPlaying?: () => void;
  /** 有聲播放被擋下、改成靜音播時通知外面（顯示「點一下開聲音」）。 */
  onSoundBlocked?: () => void;
  /** 知道影片寬高比時通知外面（Mux 讀影片本身；橫式影片要往上擺）。 */
  onAspect?: (ratio: number) => void;
  /** YouTube：播放器上下各多出幾點、由外框裁掉（把 YouTube 自己的標題列、標誌、連結鈕推到看不到的地方）。 */
  cropPad?: number;
  /** 跳到這一段的第幾秒（拖曳時間軸；n 每次不同才會跳）。 */
  seek?: { t: number; n: number } | null;
  /** 離開短影音（切到別的分頁、別的頁面、App 到背景、網頁分頁切走）：全部暫停、停在原位置；回來從原位置繼續。 */
  paused?: boolean;
  /** 這一段播完（畫面上這支）：外面自動滑到下一支；外面沒滑走（留言面板開著、拖曳時間軸中）就從頭再播。 */
  onEnded?: () => void;
  /** 影片自己動不了，要使用者點一下（怎麼點看 ReelAsk）；又動起來了＝false。 */
  onStuck?: (ask: ReelAsk | false) => void;
  /** 播到一半停住了（true）；又動了（false）。 */
  onSlow?: (slow: boolean) => void;
  /** 自動重建播放器了：回到封面＋瓢蟲。 */
  onRebuild?: () => void;
  /** 使用者點了「點一下播放」時呼叫（一定要在點擊當下直接呼叫，不可以等，不然 iPhone 不算是使用者點的）。 */
  tap?: MutableRefObject<(() => void) | null>;
  /** 讓點擊穿到 YouTube（onStuck 給 "through" 時）。 */
  through?: boolean;
};
