/**
 * 一筆教材、一個雲端檔案用哪一份逐字稿（來源 src），還有這支影片真正用得到的是哪幾分鐘。
 * 同一支影片切成好幾筆教材時，只轉用得到的那幾分鐘，片頭片尾和中間沒人用的不花額度；只要有一筆是整支播，就整支都轉。
 */
import { videoLink } from "../../shared.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";

/** 一段幾秒：逐字稿一分鐘一分鐘地轉、存、改。 */
export const PART = 60;
/** 最長做幾分鐘：再長的影片多半是放錯了（十小時）。 */
export const PARTS_MAX = 600;

/** 哪一份逐字稿；空白＝不能做（沒有聲音，或乾淨世界有自己的字幕）。 */
export const srcOf = (l: Pick<Lesson, "media">): string => (l.media && l.media.type !== "gj" ? l.media.id : "");
/** 雲端檔案：影片、聲音檔用內容本身（和課程放的是同一個檔案，就是同一份逐字稿），YouTube 連結用影片編號。 */
export function srcOfFile(f: { kind: string; file_key: string | null; url: string | null }): string {
  if (f.file_key) return f.kind === "video" || f.kind === "audio" ? `r2:${f.file_key}` : "";
  const v = f.url ? videoLink(f.url) : null;
  return v?.type === "youtube" ? `yt:${v.ref}` : "";
}
export const kindOfSrc = (src: string): "yt" | "mux" | "r2" => (src.startsWith("yt:") ? "yt" : src.startsWith("mux:") ? "mux" : "r2");
export const refOf = (src: string): string => src.slice(src.indexOf(":") + 1);

const kept = new WeakMap<Catalog, Map<string, Lesson[]>>();
/** 每一支影片被哪些教材用到（回收桶裡的卡不算）。 */
export function lessonsBySrc(cat: Catalog): Map<string, Lesson[]> {
  const had = kept.get(cat);
  if (had) return had;
  const out = new Map<string, Lesson[]>();
  for (const l of cat.lessons.values()) {
    const src = srcOf(l);
    if (src) out.set(src, [...(out.get(src) ?? []), l]);
  }
  kept.set(cat, out);
  return out;
}

/** 用得到哪幾分鐘；null＝整支都要。 */
export function neededParts(ranges: readonly { start: number | null; end: number | null }[], total: number): number[] | null {
  if (!ranges.length) return null;
  const need = new Set<number>();
  for (const r of ranges) {
    const from = Math.max(0, r.start ?? 0);
    const to = r.end && r.end > 0 ? r.end : 0;
    if (!from && !to) return null;
    const last = to ? Math.min(total - 1, Math.ceil(to / PART) - 1) : total - 1;
    for (let i = Math.floor(from / PART); i <= last; i++) need.add(i);
  }
  return need.size >= total ? null : [...need].sort((a, b) => a - b);
}

/** 哪幾分鐘有了：存成一段一段 [[0,59],[80,95]]，幾百分鐘也只有幾個字。 */
export type Have = [from: number, to: number][];
export function toHave(parts: Iterable<number>): Have {
  const out: Have = [];
  for (const p of [...new Set(parts)].sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last && last[1] === p - 1) last[1] = p;
    else out.push([p, p]);
  }
  return out;
}
export const countHave = (h: Have): number => h.reduce((n, [a, b]) => n + b - a + 1, 0);
export const hasPart = (h: Have, p: number): boolean => h.some(([a, b]) => p >= a && p <= b);
/** 這一段（秒）裡有沒有任何一分鐘已經有字。 */
export const anyIn = (h: Have, start: number | null, end: number | null): boolean => h.some(([a, b]) => (end === null || a * PART < end) && (b + 1) * PART > (start ?? 0));
/** 這一筆教材要的分鐘是不是都有了。影片長度是大概的數字，最後差幾秒不算少。 */
export function coveredBy(h: Have, l: Pick<Lesson, "start" | "end" | "media">): boolean {
  const end = l.end ?? (l.media?.seconds || null);
  if (end === null) return h.length > 0;
  const last = Math.max(0, Math.ceil((end - 3) / PART) - 1);
  for (let p = Math.floor((l.start ?? 0) / PART); p <= last; p++) if (!hasPart(h, p)) return false;
  return true;
}
