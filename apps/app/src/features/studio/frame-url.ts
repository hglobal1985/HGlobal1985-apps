/** 影片某一秒的畫面（只有我們主機的影片拿得到；YouTube 要用它自己的播放器看）。 */
import { apiUrl } from "@kit/data";
import type { MediaInfo } from "@shared/studio.ts";

export const peekUrl = (media: string, at?: number): string => apiUrl(`/studio/peek?media=${encodeURIComponent(media)}${at === undefined ? "" : `&at=${Math.round(at * 10) / 10}`}`);
export const frameUrl = (m: MediaInfo, at: number): string | null => (m.type === "mux" ? peekUrl(m.id, at) : null);
