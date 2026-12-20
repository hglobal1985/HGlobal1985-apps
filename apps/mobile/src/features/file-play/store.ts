import { useEffect, useSyncExternalStore } from "react";
import { api, resolveUrl, type Playback } from "@/api/client";
import { engine } from "@/features/player/engine";
import { playbackFingerprint, trackMode, type Track } from "@/features/player/engine.types";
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
let hosts = 0;
let loadingKey: string | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const subscribe = (f: () => void) => (subs.add(f), () => void subs.delete(f));

/**
 * 2026-12-21 杜杜龍：附件影音改用「全站同一個播放器」（engine＋PlayerLayer，和課程教材、儲存櫃同一套）：
 * 時間軸樣式、半透明控制列、離開頁面自動縮成小視窗、全站只有一個播放器，全部跟著共用模組。
 * 這裡只記得「哪一個附件在播」（列上標播放中）；播放狀態一律讀 engine。全站播放器換成別的東西就自動清掉。
 */
const fileTrackKey = (key: string) => `file:${key}`;
let fstate = { playing: false, loading: true };
/**
 * 快速連點的保護（杜杜龍 2026-12-21 錄影：在不同頭像之間快速點來點去，按美力之星卻播陳雯詠、兩個瓢蟲一起轉）：
 * 播放連結要向伺服器拿，拿到之前使用者如果又點了別的（另一個附件，或任何課程影片），這次就作廢，不可以晚到又把播放器搶回來。
 * reqSeq＝最新的一次點擊；pendingFrom＝點下去那一刻全站播放器在播哪一軌（全站播放器換了軌＝使用者點了別的）。
 */
let reqSeq = 0;
let pendingFrom: string | undefined;
engine.subscribe(() => {
  const s = engine.getSnapshot();
  if (loadingKey && s.track?.key !== pendingFrom) {
    reqSeq++;
    loadingKey = null;
  }
  if (cur && s.track?.key !== fileTrackKey(cur.key)) {
    cur = null;
    emit();
    return;
  }
  if (cur && (fstate.playing !== s.playing || fstate.loading !== s.loading)) {
    fstate = { playing: s.playing, loading: s.loading };
    emit();
  }
});

/** 目前播放中的附件影音（沒有＝null）。 */
export function useFilePlay(): FilePlayItem | null {
  return useSyncExternalStore(subscribe, () => cur, () => cur);
}
/** 有沒有頁面登記了封面舞台。 */
export function useFileStageHosts(): number {
  return useSyncExternalStore(subscribe, () => hosts, () => hosts);
}
/** 課程頁登記「我上方有封面舞台」：附件影音就在舞台原地播放；離開頁面全站播放器自動縮成小視窗繼續播（不再停止）。 */
export function useFileStageHost(): FilePlayItem | null {
  useEffect(() => {
    hosts++;
    emit();
    return () => {
      hosts--;
      emit();
    };
  }, []);
  return useFilePlay();
}

/** 目前播放中的檔案編號（不需要重畫時用）。 */
export const currentFileKey = (): string | null => cur?.key ?? null;
/** 附件在全站播放器裡的播放軌編號（舞台 PlayerSlot 用）。 */
export const fileStageKey = (x: FilePlayItem): string => fileTrackKey(x.key);
/** 列上再點一次正在播的那一列＝播放／暫停。 */
export function toggleFile() {
  engine.toggle();
}
export function useFileState(): { playing: boolean; loading: boolean } {
  return useSyncExternalStore(subscribe, () => fstate, () => fstate);
}

/** `dl://附件編號`（檔案網址）→ 播放連結，交給全站播放器播放。href＝小視窗「放大」回到哪一頁（預設目前頁面）。 */
export async function playFile(x: { key: string; url: string; title: string; media: FileMediaKind; subtitle?: string; artwork?: string | null; href?: string }): Promise<void> {
  if (cur?.key === x.key || loadingKey === x.key) return;
  const seq = ++reqSeq;
  loadingKey = x.key;
  pendingFrom = engine.getSnapshot().track?.key;
  try {
    const { url } = await api<{ url: string }>("POST", `/materials/${encodeURIComponent(x.url.slice("dl://".length))}/ticket`, { play: true });
    if (seq !== reqSeq) return; // 等待中又點了別的：這次作廢
    trackFeature("open_material");
    const uri = resolveUrl(url);
    const playback: Playback = { kind: x.media === "audio" ? "audio" : "video", url: uri, start: null, end: null };
    const href = x.href ?? (typeof window !== "undefined" ? window.location.pathname + window.location.search : "/");
    const art = x.artwork ?? null;
    const t: Track = { key: fileTrackKey(x.key), fp: playbackFingerprint(playback), courseId: "file", lessonId: x.key, title: x.title, subtitle: x.subtitle ?? "", mode: trackMode(playback), playback, artwork: art, cover: art, ownArt: !!art, origin: { href, captions: null } };
    cur = { key: x.key, title: x.title, media: x.media, uri };
    fstate = { playing: false, loading: true };
    emit();
    void engine.request(t);
  } catch (e) {
    if (seq === reqSeq) flashText((e as Error).message || "播放失敗，請稍後再試");
  } finally {
    if (seq === reqSeq) loadingKey = null;
  }
}
/** 停止並收起（課程頁舞台回到封面）。 */
export function stopFile(): void {
  if (!cur) return;
  cur = null;
  engine.close();
  emit();
}
