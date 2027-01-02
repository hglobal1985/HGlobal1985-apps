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
  /** 在哪一頁的播放位置出現（課程編號；聽課模式是 "listen"）；人在別頁就縮在角落。 */
  place: string;
  /** 聽課模式：只聽聲音，播完接聽課清單的下一筆。 */
  listen: boolean;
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
  /** 字幕去哪裡拿；沒有字幕是 null。 */
  cues: string | null;
  /** 放在 NAS 上的影片：播不出來時不顯示錯誤，收回封面、輕輕說這一句。 */
  soft?: string;
  /** 課程的教材才有：記學習時數、自動接下一筆。 */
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
  /** 叫它播了，一直沒動（多半是 YouTube 在播廣告）；false＝動了、不用等了，原本的畫面也收回去了。 */
  slow(on: boolean): void;
  bad(b: Bad): void;
};
/** sound＝YouTube 影片我們存的聲音檔：手機一縮小就改播它。spare＝sound 是壓小的那一份，播不出來時改用這一份。 */
export type Start = Pick<Track, "source" | "start" | "end"> & { from: number; rate: number; sound: string | null; spare?: string | null };
/** 兩種：YouTube 的外框、自己的影片和聲音。各自只建一次，換影片時沿用（內建瀏覽器的「可以出聲音」才不會不見）。 */
export type Engine = {
  load(o: Start, play: boolean): void;
  play(): void;
  pause(): void;
  seek(sec: number): void;
  rate(x: number): void;
  mute(on: boolean): void;
  stop(): void;
  /** 在手指按下去的那一刻叫：先拿到「可以出聲音」的許可，等一下才接得上。 */
  wake?(): void;
  /** 先接好一個聲音檔：只讀檔頭、靜音播一下就停，等一下換過來馬上能播，手機也才准。still＝只讀檔頭，不用播那一下。 */
  prime?(url: string, still?: boolean): void;
  /** 已經接好（prime）的聲音檔，把這一秒附近先下載好：換過來的時候不用等網路。 */
  near?(sec: number): void;
  /** 已經接好（prime）的聲音檔，跟著 YouTube 一起播、由它出聲（pair.ts）。sec＝畫面現在第幾秒。loud＝對上以前就先出聲（YouTube 已經靜音了）。對上了、真的有聲音才回傳 on；cut＝被手機停掉了；bad＝這個檔播不出來。 */
  along?(sec: number, rate: number, muted: boolean, loud: boolean): "on" | "wait" | "cut" | "bad";
  /** 不跟了，停下來。 */
  apart?(): void;
  /** 只有 YouTube：聲音由聲音檔出，它一直靜音。 */
  quiet?(on: boolean): void;
  /** 只有 YouTube：露出它原本的畫面，按得到廣告的「略過」。影片一動就自己收回去。 */
  raw?(on: boolean): void;
  /** 只有 YouTube：不用了，整個拿掉（食譜裡的小播放器；全站那一個一直留著）。 */
  drop?(): void;
};
export const isYt = (s: PlaySource): boolean => s.type === "yt";
/** 只有聲音、沒有畫面。 */
export const isSound = (s: PlaySource): boolean => s.type !== "yt" && !!s.sound;
export const RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
