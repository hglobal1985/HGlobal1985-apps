import { useEffect, useSyncExternalStore } from "react";
import { api, type CaptionCue, type LessonCaptions } from "@/api/client";
import { trackCaptionsPath, type Track } from "./engine.types";

/**
 * CC 字幕（杜杜龍 2026-12-16）：教材的逐字稿有時間軸時，播放器可以開關字幕，照播放秒數顯示當下那一句。
 * 字幕資料來自 GET /courses/…/lessons/…/captions（後台「逐字稿批次設定」決定開不開放、預設開不開、字體大小）。
 * 【永久】字幕強制打開（杜杜龍 2026-12-20，取代「記住使用者的選擇」）：每次進入（每一支影片、每次重新整理）都自動打開；
 * 使用者可以在看的當下按關，但不記住，下一次進入、或按全螢幕（含轉橫自動全螢幕）時又會自動打開（forceCaptionsOn）。
 * 後台「預設開不開」也不再影響；只有後台「開放字幕」關掉、或這支沒有字幕時才不顯示。
 */
type State = { key: string | null; data: LessonCaptions | null; on: boolean };
let state: State = { key: null, data: null, on: true };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
try {
  localStorage.removeItem("hglobal:learn:cc"); // 舊版記住的「關閉」清掉（只是字幕偏好，跟登入無關）
} catch {
  /* 不能用就算了 */
}

let cur: Track | null = null;
function load(t: Track) {
  if (state.key === t.key) return;
  cur = t;
  set({ key: t.key, data: null, on: true });
  const path = trackCaptionsPath(t);
  if (!path) return;
  api<LessonCaptions>("GET", path)
    .then((data) => {
      if (state.key !== t.key) return;
      set({ data, on: true });
    })
    .catch(() => undefined); // 拿不到字幕不影響播放
}

/**
 * 逐字稿改過之後馬上重新讀字幕（杜杜龍 2026-12-20：刪掉一整段後按播放，影片上還會跑出刪掉的字，要重新整理才同步）。
 * 只重讀正在播放的這一支；開關狀態不變。
 */
export function reloadCaptions(key: string | null | undefined) {
  const t = cur;
  if (!key || !t || state.key !== key) return;
  const path = trackCaptionsPath(t);
  if (!path) return;
  api<LessonCaptions>("GET", path)
    .then((data) => {
      if (state.key === key) set({ data });
    })
    .catch(() => undefined);
}

/** 進入全螢幕時呼叫：字幕一律重新打開。 */
export function forceCaptionsOn() {
  if (!state.on) set({ on: true });
}

export function toggleCaptions() {
  set({ on: !state.on }); // 只在這次有效，不記住
}

/** 目前這一堂的字幕狀態：enabled＝後台有開放；has＝這支有字幕；on＝使用者開著。 */
export function useCaptions(t: Track | null): { enabled: boolean; has: boolean; on: boolean; size: number; cues: CaptionCue[] } {
  const s = useSyncExternalStore((l) => (listeners.add(l), () => void listeners.delete(l)), () => state, () => state);
  const key = t?.key ?? null;
  useEffect(() => {
    if (t) load(t);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const d = s.key === key ? s.data : null;
  return { enabled: !!d?.enabled, has: !!d?.cues.length, on: s.on, size: d?.size ?? 2, cues: d?.cues ?? [] };
}

export { cueAt } from "@/features/player/viewer-captions"; // 找「這一秒該顯示哪一句」：和儲存櫃檢視視窗共用同一份
