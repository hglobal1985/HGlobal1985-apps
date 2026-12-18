import { useSyncExternalStore } from "react";

/**
 * 全站背景上傳（杜杜龍 2026-12-18）：上傳一開始就登記在這裡，離開聊天室、換到別的頁面都繼續傳，不會中斷；
 * 進度統一顯示在根版面的上傳狀態列（upload-status-bar.tsx，上方工具列正下方、每一頁都看得到）。
 * 這裡只存畫面要的狀態，不存檔案內容。
 */
export type UploadTask = { id: number; label: string; pct: number | null; abort: () => void };

let tasks: UploadTask[] = [];
let seq = 0;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

/** 開始一個上傳工作：回傳更新進度、結束的函式與取消訊號。 */
export function startUploadTask(label: string): { signal: AbortSignal; update: (s: { label: string; pct: number | null } | null) => void; done: () => void } {
  const ctl = new AbortController();
  const id = ++seq;
  tasks = [...tasks, { id, label, pct: 0, abort: () => ctl.abort() }];
  emit();
  return {
    signal: ctl.signal,
    update: (s) => {
      if (!s) return;
      tasks = tasks.map((t) => (t.id === id ? { ...t, label: s.label, pct: s.pct } : t));
      emit();
    },
    done: () => {
      tasks = tasks.filter((t) => t.id !== id);
      emit();
    },
  };
}

/** 取消全部正在上傳的工作（狀態列的 ✕）。 */
export function cancelAllUploads() {
  tasks.forEach((t) => t.abort());
}

const get = () => tasks;
export function useUploadTasks(): UploadTask[] {
  return useSyncExternalStore(
    (f) => {
      subs.add(f);
      return () => void subs.delete(f);
    },
    get,
    get,
  );
}
