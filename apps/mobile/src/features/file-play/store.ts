import { useEffect, useSyncExternalStore } from "react";
import { api, resolveUrl } from "@/api/client";
import { engine } from "@/features/player/engine";
import { flashText } from "@/ui/flash-notice";
import { trackFeature } from "@/lib/feature-track";

/**
 * 【附件影音直接播放：唯一模組】（杜杜龍 2026-12-12「附件的影片、音檔點了直接在上方封面處播放；統一模組元件」）
 * - 哪些檔案算影音：伺服器判斷（launch `core/file-media.ts`），教材帶 `fileMedia`、附件帶 `media`。
 * - 點了 `playFile()`：先向伺服器要「播放連結」（`POST /materials/:id/ticket` body `{play:true}`，同樣檢查權限，但不算下載次數、3 小時內可重複讀），
 *   正在播的課程影片直接關掉（杜杜龍 2026-12-13 回報「影片播放器有二個」：原本只暫停，舞台被附件占走後課程影片縮成右下角迷你視窗，畫面同時出現兩個播放器；全站同一時間只能有一個播放器）。
 * - 顯示在哪：頁面上方有封面舞台的（課程頁）用 `useFileStageHost()` 登記，舞台原地換成 `FileStagePlayer`；
 *   沒有舞台的頁面由全站的 `FilePlayHost` 改用全螢幕播放器（VideoViewer）。離開課程頁自動停止。
 * 列的長相（左側播放三角形／音符、右側下載鈕）在 `row-parts.tsx`。要改行為只改這個資料夾。
 */
export type FileMediaKind = "video" | "audio";
export type FilePlayItem = { key: string; title: string; media: FileMediaKind; uri: string };

let cur: FilePlayItem | null = null;
/** 播放器回報的狀態（列上的播放中呼吸動畫 NowPlayingIcon 用）＋播放器登記的「播放／暫停」動作。 */
let fstate = { playing: false, loading: true };
let toggler: (() => void) | null = null;
let hosts = 0;
let loadingKey: string | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/** 目前播放中的附件影音（沒有＝null）。 */
export function useFilePlay(): FilePlayItem | null {
  return useSyncExternalStore(subscribe, () => cur, () => cur);
}
/** 有沒有頁面登記了封面舞台（沒有就用全螢幕播放器）。 */
export function useFileStageHosts(): number {
  return useSyncExternalStore(subscribe, () => hosts, () => hosts);
}
/** 課程頁登記「我上方有封面舞台」：附件影音就在舞台原地播放；頁面離開時自動停止。 */
export function useFileStageHost(): FilePlayItem | null {
  useEffect(() => {
    hosts++;
    emit();
    return () => {
      hosts--;
      if (hosts === 0) cur = null;
      emit();
    };
  }, []);
  return useFilePlay();
}

/** 目前播放中的檔案編號（不需要重畫時用）。 */
export const currentFileKey = (): string | null => cur?.key ?? null;
/** 播放器（FileStagePlayer）回報狀態、登記播放／暫停。 */
export function reportFileState(playing: boolean, loading: boolean) {
  if (fstate.playing === playing && fstate.loading === loading) return;
  fstate = { playing, loading };
  emit();
}
export function registerFileToggle(f: (() => void) | null) {
  toggler = f;
}
/** 列上再點一次正在播的那一列＝播放／暫停（和課程影片同一個做法）。 */
export function toggleFile() {
  toggler?.();
}
export function useFileState(): { playing: boolean; loading: boolean } {
  return useSyncExternalStore(subscribe, () => fstate, () => fstate);
}

/** `dl://附件編號`（檔案網址）→ 播放連結，開始播放。 */
export async function playFile(x: { key: string; url: string; title: string; media: FileMediaKind }): Promise<void> {
  if (cur?.key === x.key || loadingKey === x.key) return;
  loadingKey = x.key;
  try {
    const { url } = await api<{ url: string }>("POST", `/materials/${encodeURIComponent(x.url.slice("dl://".length))}/ticket`, { play: true });
    engine.close(); // 只暫停的話課程影片會縮成迷你視窗，變成兩個播放器（杜杜龍 2026-12-13）
    trackFeature("open_material");
    cur = { key: x.key, title: x.title, media: x.media, uri: resolveUrl(url) };
    fstate = { playing: false, loading: true };
    emit();
  } catch (e) {
    flashText((e as Error).message || "播放失敗，請稍後再試");
  } finally {
    loadingKey = null;
  }
}
/** 停止並收起（課程頁舞台回到封面）。 */
export function stopFile(): void {
  if (!cur) return;
  cur = null;
  emit();
}
