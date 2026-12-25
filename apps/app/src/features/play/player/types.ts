/** 全站唯一的播放器：共用的型別。秒數一律是影片原始的秒數，畫面上顯示時才扣掉起點。 */
import type { PlayInfo, PlaySource } from "@shared/watch/course.ts";
import type { Pic } from "@shared/content.ts";

/** 要播的一筆：課程的教材，或雲端檔案、聊天、附件裡的影片和聲音。 */
export type Track = {
  /** `lesson:編號`、`file:編號`：同一筆再按一次只是繼續播，不會重來。 */
  key: string;
  title: string;
  /** 標題下面那一行（課程名稱、檔案是誰傳的）。 */
  sub: string;
  /** 這一筆在哪一頁：小視窗按「回去看」去那裡。 */
  href: string;
  /** 在哪一頁的播放位置出現（課程編號）；人在別頁就縮在角落。 */
  place: string;
  source: PlaySource;
  start: number;
  /** null＝播到結尾。 */
  end: number | null;
  /** 從第幾秒開始；null＝從頭。 */
  from: number | null;
  ratio: number | null;
  pic: Pic | null;
  /** 分享者的照片，縮成小圓球時輪流出現。 */
  faces: readonly string[];
  /** 課程的教材才有：記學習時數、字幕、自動接下一筆。 */
  info: PlayInfo | null;
};

/** ready＝準備好了，還沒開始。 */
export type Phase = "loading" | "ready" | "playing" | "paused" | "waiting" | "ended" | "bad";
export type Bad = { why: "gone" | "embed" | "net"; text: string };

/** 播放程式告訴外面的事。 */
export type Report = {
  phase(p: Exclude<Phase, "loading" | "bad">): void;
  time(sec: number): void;
  /** 整支影片到第幾秒結束。 */
  long(sec: number): void;
  buffered(sec: number): void;
  shape(ratio: number): void;
  /** 直播。 */
  live(): void;
  /** 瀏覽器不准自己開始有聲音的播放：muted＝先靜音播了；不然就是要使用者再點一下。 */
  held(muted: boolean): void;
  bad(b: Bad): void;
};
export type Start = Pick<Track, "source" | "start" | "end"> & { from: number; rate: number };
/** 兩種：YouTube 的外框、自己的影片和聲音。各自只建一次，換影片時沿用（內建瀏覽器的「可以出聲音」才不會不見）。 */
export type Engine = {
  load(o: Start, play: boolean): void;
  play(): void;
  pause(): void;
  seek(sec: number): void;
  rate(x: number): void;
  mute(on: boolean): void;
  stop(): void;
};
export const isYt = (s: PlaySource): boolean => s.type === "yt";
/** 只有聲音、沒有畫面。 */
export const isSound = (s: PlaySource): boolean => s.type === "file" && s.sound;
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
