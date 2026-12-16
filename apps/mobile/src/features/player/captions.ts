import { useEffect, useSyncExternalStore } from "react";
import { api, type CaptionCue, type LessonCaptions } from "@/api/client";
import type { Track } from "./engine.types";

/**
 * CC 字幕（杜杜龍 2026-12-16）：教材的逐字稿有時間軸時，播放器可以開關字幕，照播放秒數顯示當下那一句。
 * 字幕資料來自 GET /courses/…/lessons/…/captions（後台「逐字稿批次設定」決定開不開放、預設開不開、字體大小）。
 * 使用者自己按過開關後記在瀏覽器（之後每支影片都照他的選擇）；沒按過就照後台的預設。
 */
const KEY = "hglobal:learn:cc";
type State = { key: string | null; data: LessonCaptions | null; on: boolean };
let state: State = { key: null, data: null, on: false };
const listeners = new Set<() => void>();
const set = (p: Partial<State>) => {
  state = { ...state, ...p };
  listeners.forEach((l) => l());
};
const userChoice = (): boolean | null => {
  try {
    const v = localStorage.getItem(KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
};

function load(t: Track) {
  if (state.key === t.key) return;
  set({ key: t.key, data: null });
  api<LessonCaptions>("GET", `/courses/${t.courseId}/lessons/${t.lessonId}/captions`)
    .then((data) => {
      if (state.key !== t.key) return;
      set({ data, on: userChoice() ?? data.defaultOn });
    })
    .catch(() => undefined); // 拿不到字幕不影響播放
}

export function toggleCaptions() {
  const on = !state.on;
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    /* 存不了就只在這次有效 */
  }
  set({ on });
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

/** 這一秒該顯示哪一句（沒有＝空字串）。句子照開始時間排好，用二分法找。 */
export function cueAt(cues: CaptionCue[], sec: number): string {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid];
    if (sec < c.s) hi = mid - 1;
    else if (sec > c.e + 0.4) lo = mid + 1;
    else return c.t;
  }
  return "";
}
