import { useApi } from "@/state/session";
import type { LessonCaptions } from "@/api/client";

/** 儲存櫃檔案的 CC 字幕（杜杜龍 2026-12-17）：打開播放視窗時才抓；拿不到（沒權限、還沒有逐字稿）就是沒有字幕，不影響播放。 */
export function useLockerCaptions(itemId: string | null | undefined, linkToken?: string, shareToken?: string): LessonCaptions | null {
  const q = [linkToken ? `k=${encodeURIComponent(linkToken)}` : "", shareToken ? `t=${encodeURIComponent(shareToken)}` : ""].filter(Boolean).join("&");
  return useApi<LessonCaptions>(itemId ? `/locker/item/${encodeURIComponent(itemId)}/captions${q ? `?${q}` : ""}` : null).data ?? null;
}
