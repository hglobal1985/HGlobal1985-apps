import { useEffect } from "react";
import { api, lockerYoutubeId, type LockerItem } from "@/api/client";
import { detectYoutubeSeconds } from "@/features/admin/youtube-duration";

const tried = new Set<string>();

/**
 * 替還沒有長度的 YouTube 連結補上長度（杜杜龍 2026-12-16）：伺服器存連結時讀不到長度的，
 * 由能管理儲存櫃的人的畫面在背景量（一次一支、每支只試一次），量到就存回去、重新整理清單。畫面上不顯示任何東西。
 */
export function YoutubeLengthFill({ items, onDone }: { items: LockerItem[]; onDone: () => void }) {
  const next = items.find((x) => x.durationSec === 0 && lockerYoutubeId(x) && !tried.has(x.id));
  const id = next?.id;
  const vid = next ? lockerYoutubeId(next) : null;
  useEffect(() => {
    if (!id || !vid) return;
    tried.add(id);
    let alive = true;
    void detectYoutubeSeconds(vid)
      .then((sec) => (sec && sec > 0 ? api("PUT", `/locker/items/${encodeURIComponent(id)}`, { durationSec: Math.round(sec) }) : null))
      .then((r) => alive && r && onDone())
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [id, vid]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
