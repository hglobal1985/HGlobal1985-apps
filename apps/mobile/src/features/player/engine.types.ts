import { lessonHref } from "@/lib/lesson-href";
import type { Playback } from "@/api/client";

export type TrackMode = "audio" | "video" | "youtube";

/**
 * 一個「正在播放或準備播放」的章節。key 相同且 fp（內容指紋）相同＝同一堂，回到課程頁不會重新載入；
 * key 相同但 fp 不同（章節被編輯過時間軸、換了影片來源）＝要重新載入。
 */
export type Track = {
  key: string;
  /** 內容指紋：來源種類＋影片編號或網址（去掉會變的簽章參數）＋起訖秒數。 */
  fp: string;
  courseId: string;
  lessonId: string;
  title: string;
  subtitle: string;
  mode: TrackMode;
  playback: Playback;
  /** 通知欄播放器的圖片：課程 EDM（沒有就用封面）。純音檔另外優先用音檔內嵌的專輯封面。 */
  artwork: string | null;
  /** 這一堂有自訂封面（音檔專屬封面）：優先於音檔內嵌的專輯封面。 */
  ownArt?: boolean;
  /** Mux 影片黑邊背景用的縮圖秒數（管理者指定；沒有＝起點，起點也沒有＝第 20 秒）。 */
  thumbSecond?: number;
  /** 影片固定縮圖（伺服器擷取「開始時間／縮圖秒數」那一秒存好的圖，杜杜龍 2026-12-10）：有就直接用，不再另外向伺服器要截圖。 */
  frame?: string;
  /** 分享者大頭照（迷你播放器小圓圖第一順位輪播，杜杜龍 2026-12-11）：一位分享者＝他全部的照片；多位＝所有分享者的全部照片。 */
  faces?: string[];
  /** 教材自己的封面圖（不含自動截圖、不含課程 EDM；小圓圖第二順位）。 */
  cover?: string | null;
  /**
   * 不是課程教材的播放來源（杜杜龍 2026-12-17：Line儲存櫃檔案分享頁也用全站同一個播放器）：
   * href＝迷你播放器「放大」要回到哪一頁；captions＝CC 字幕去哪裡抓（null＝沒有字幕）。沒有 origin＝課程教材。
   */
  origin?: { href: string; captions: string | null };
};

export type Snapshot = {
  track: Track | null;
  playing: boolean;
  /** 目前播放位置（秒，影片本身的時間）。 */
  position: number;
  duration: number;
  loading: boolean;
  error: string | null;
  /** 這一段（時間軸區間或整支）播放完畢。 */
  segmentEnded: boolean;
  /** 目前顯示在課程頁上的播放區塊屬於哪一個 track（沒有＝已離開課程頁，進入迷你播放器模式）。 */
  slotKey: string | null;
  /** 迷你播放器縮成小圓圖（播放中會旋轉）。換播另一堂時會恢復。 */
  collapsed: boolean;
  /** 目前顯示的圖片（課程 EDM；純音檔有內嵌專輯封面時用封面）。 */
  artworkUrl: string | null;
  /** 最近一次「該顯示影片操作提示」的時間（毫秒）；進入影片、觸摸影片、拖曳時間軸時更新。 */
  hintAt: number;
  /** 正在從這一堂換到同一門課的另一堂（使用者在上課頁點了章節清單）：換好之前不顯示迷你播放器，也不再詢問。 */
  switching: boolean;
  /** 目前的播放倍數（1＝正常；可切換 1.2／1.5／1.8／2）。換課、關閉播放後仍沿用。 */
  rate: number;
  /** 每次真正載入一支影片就加 1：用來分辨「這一次載入」，避免舊的非同步回呼、舊的 iframe 訊息影響新的一堂。 */
  loadId: number;
  /** 這一支是正在進行中的 YouTube 直播（杜杜龍 2026-12-22：時間軸不顯示長度，改顯示「直播中」）。 */
  live: boolean;
};

export const EMPTY: Snapshot = { track: null, playing: false, position: 0, duration: 0, loading: false, error: null, segmentEnded: false, slotKey: null, collapsed: false, artworkUrl: null, hintAt: 0, switching: false, rate: 1, loadId: 0, live: false };

// 倍數檔位、時間文字：搬到共用元件 features/player/time-format.ts（杜杜龍 2026-11-27，與繳作業系統共用播放控制列）。
export { RATES, nextRate, rateText, remainingText, formatClock } from "@/features/player/time-format";

export const trackMode = (p: Playback): TrackMode => (p.kind === "youtube" ? "youtube" : p.kind === "audio" ? "audio" : "video");

/** 內容指紋：同一堂的播放內容沒變就相同（Mux 的簽章網址每次都不同，所以只看網址路徑）。 */
export const playbackFingerprint = (p: Playback): string => `${p.kind}|${p.kind === "youtube" ? p.videoId : p.url.split("?")[0]}|${p.start ?? ""}|${p.end ?? ""}`;

export function buildTrack(p: Playback, meta: { courseId: string; lessonId: string; title: string; subtitle: string; artwork: string | null; ownArt?: boolean; thumbSecond?: number; frame?: string; faces?: string[]; cover?: string | null; origin?: Track["origin"] }): Track {
  return { key: `${meta.courseId}:${meta.lessonId}`, fp: playbackFingerprint(p), ...meta, mode: trackMode(p), playback: p };
}

/** 這一堂的時間軸區間（秒）。 */
export const segmentOf = (t: Track): { start: number; end: number | null } => ({ start: t.playback.start ?? 0, end: t.playback.end ?? null });
/** 開始播放的秒數：有續播記憶（resumeAt）就從那裡接著播，否則從這一堂的起點。 */
export const resumeOf = (t: Track): number => t.playback.resumeAt ?? segmentOf(t).start;




/** 迷你播放器「放大」、音檔迷你列點標題要回到哪一頁：課程教材＝課程頁那一堂；其他來源（儲存櫃檔案）＝它自己的頁面。 */
export const trackHref = (t: Track): string => t.origin?.href ?? lessonHref(t.courseId, t.lessonId);
/** 這個播放軌的 CC 字幕網址（API 路徑）；null＝沒有字幕可抓。 */
export const trackCaptionsPath = (t: Track): string | null => (t.origin ? t.origin.captions : `/courses/${t.courseId}/lessons/${t.lessonId}/captions`);
