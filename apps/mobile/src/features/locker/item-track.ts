import { LOCKER_NAME, isLockerAudio, lockerYoutubeId, resolveUrl, youtubeThumbUrl, type LockerItemPage, type Playback } from "@/api/client";
import { playbackFingerprint, trackMode, type Track } from "@/features/player/engine.types";

/**
 * 把 Line儲存櫃的影片、聲音檔、YouTube 影片、乾淨世界影片（串流網址由伺服器給，杜杜龍 2026-12-23）組成「全站播放器」的播放軌（杜杜龍 2026-12-17：檔案分享頁比照課程教材的播放器，
 * 離開頁面自動縮成長方形小視窗、再縮成小圓圖繼續播）。不是可以播放的檔案＝null。
 * href＝小視窗按「放大」要回到的檔案頁（帶著原本的分享碼）；query＝抓 CC 字幕要帶的分享碼參數。
 */
export function lockerTrack(data: LockerItemPage, href: string, query: string): Track | null {
  const it = data.item;
  const yt = lockerYoutubeId(it);
  const playback: Playback | null = yt ? { kind: "youtube", videoId: yt, ...(data.bgAudio ? { bgAudio: data.bgAudio } : {}), start: null, end: null } : data.stream ? { kind: "hls", url: data.stream, start: null, end: null } : it.kind === "video" ? { kind: "video", url: resolveUrl(it.url), start: null, end: null } : isLockerAudio(it) ? { kind: "audio", url: it.url, start: null, end: null } : null;
  if (!playback) return null;
  const art = yt ? youtubeThumbUrl(yt) : it.thumbUrl ? resolveUrl(it.thumbUrl) : null;
  return {
    key: `locker:${it.id}`,
    fp: playbackFingerprint(playback),
    courseId: "locker",
    lessonId: it.id,
    title: it.name,
    subtitle: `${data.ownerName}的${LOCKER_NAME}`,
    mode: trackMode(playback),
    playback,
    artwork: art,
    cover: art,
    ownArt: !!art,
    origin: { href, captions: `/locker/item/${encodeURIComponent(it.id)}/captions${query ? `?${query}` : ""}` },
  };
}
