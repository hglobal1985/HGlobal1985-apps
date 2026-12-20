import { useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { api, resolveUrl } from "@/api/client";
import { engine } from "@/features/player/engine";

/**
 * 上傳的影片／音檔教材的「時間長度」（杜杜龍 2026-12-21：影音檔不顯示檔案大小，改顯示時間長度，比照其他影片）。
 * 伺服器沒有記錄長度，所以由瀏覽器只讀檔案開頭的資訊（preload=metadata，不下載整個檔）量出長度，存在這台裝置（localStorage）；
 * 播放過的也會從全站播放器記下來。一次只量一個，量不到就不顯示（不再退回顯示 MB）。
 */
const KEY = "hg-file-dur";
let cache: Record<string, number> = {};
try {
  cache = JSON.parse((typeof localStorage !== "undefined" && localStorage.getItem(KEY)) || "{}") as Record<string, number>;
} catch {
  cache = {};
}
const subs = new Set<() => void>();
const save = (id: string, sec: number) => {
  if (!(sec > 0) || !isFinite(sec) || cache[id] === sec) return;
  cache = { ...cache, [id]: sec };
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* 存不了就只記在這次 */
  }
  subs.forEach((f) => f());
};
engine.subscribe(() => {
  const s = engine.getSnapshot();
  if (s.track?.courseId === "file" && s.duration > 0) save(s.track.lessonId, s.duration);
});

const queue: { id: string; url: string; media: "video" | "audio" }[] = [];
const asked = new Set<string>();
let running = false;
async function pump() {
  if (running) return;
  running = true;
  while (queue.length) {
    const job = queue.shift()!;
    try {
      const { url } = await api<{ url: string }>("POST", `/materials/${encodeURIComponent(job.url.slice("dl://".length))}/ticket`, { play: true });
      const sec = await new Promise<number>((done) => {
        const el = document.createElement(job.media === "audio" ? "audio" : "video");
        const end = (v: number) => (el.removeAttribute("src"), el.load(), done(v));
        const t = setTimeout(() => end(0), 15000);
        el.preload = "metadata";
        el.muted = true;
        el.onloadedmetadata = () => (clearTimeout(t), end(el.duration));
        el.onerror = () => (clearTimeout(t), end(0));
        el.src = resolveUrl(url);
      });
      save(job.id, sec);
    } catch {
      /* 量不到就不顯示 */
    }
  }
  running = false;
}

/** 影音教材的長度（分鐘，量到之前＝0）。 */
export function useFileMinutes(id: string, url: string | null | undefined, media: "video" | "audio" | undefined): number {
  const sec = useSyncExternalStore((f) => (subs.add(f), () => void subs.delete(f)), () => cache[id] ?? 0, () => 0);
  useEffect(() => {
    if (!media || !url || sec > 0 || Platform.OS !== "web" || asked.has(id)) return;
    asked.add(id);
    queue.push({ id, url, media });
    void pump();
  }, [id, url, media, sec]);
  return sec > 0 ? Math.max(1, Math.round(sec / 60)) : 0; // 整數分鐘（杜杜龍 2026-12-21「14.625分鐘」亂掉）
}
