import { useEffect, useState } from "react";
import { api, isGjUrl, type VideoSource } from "@/api/client";

/**
 * 貼上的網址是不是乾淨世界的影片（杜杜龍 2026-12-23「合併一個按鈕，讓他自動判斷網址來源」）：看網域就知道是不是乾淨世界，
 * 名稱、長度、能不能在站內播放要問伺服器（短網址也只有伺服器查得到）。查過的記住，同一個網址不重問。
 * on＝是乾淨世界的網址；video＝查到的影片；video.hls 是空的＝只能到乾淨世界官方網站看，原因在 video.note；note＝要給使用者看的一句話。
 */
export type GanjingInfo = { on: boolean; loading: boolean; video: VideoSource | null; note: string | null };
const seen = new Map<string, VideoSource | null>();

export async function askGanjing(url: string): Promise<VideoSource | null> {
  const key = url.trim();
  if (!seen.has(key)) seen.set(key, await api<VideoSource | null>("GET", `/video-source?url=${encodeURIComponent(key)}`));
  return seen.get(key) ?? null;
}

const OFF: GanjingInfo = { on: false, loading: false, video: null, note: null };
const NOT_VIDEO = "這不是單一影片的網址；請到乾淨世界打開那支影片，按「分享 › 複製連結」再貼上";
const done = (video: VideoSource | null): GanjingInfo => ({ on: true, loading: false, video, note: video ? (video.hls ? null : video.note ?? "這支影片只能到乾淨世界官方網站觀看") : NOT_VIDEO });

export function useGanjing(url: string | null | undefined): GanjingInfo {
  const key = isGjUrl(url) ? url!.trim() : "";
  const [state, setState] = useState<GanjingInfo & { key: string }>({ ...OFF, key: "" });
  useEffect(() => {
    if (!key) return setState({ ...OFF, key });
    if (seen.has(key)) return setState({ ...done(seen.get(key) ?? null), key });
    let alive = true;
    setState({ on: true, loading: true, video: null, note: null, key });
    const t = setTimeout(() => {
      askGanjing(key)
        .then((v) => alive && setState({ ...done(v), key }))
        .catch((e: Error) => alive && setState({ on: true, loading: false, video: null, note: e.message, key }));
    }, 500);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key]);
  // 網址剛換、還沒開始查的那一瞬間也算查詢中，畫面不要閃舊的影片。
  return !key ? OFF : state.key === key ? state : { on: true, loading: true, video: null, note: null };
}
