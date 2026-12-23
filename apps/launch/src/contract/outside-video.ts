/**
 * 站外影片來源（乾淨世界、Odysee）查到的資料（杜杜龍 2026-12-23，先給「影片來源測試」頁用）。
 * hls＝行動大學播放器可以直接播的串流；null＝這支只能用官方播放器（原因寫在 note）。embed＝官方嵌入播放器網址。
 */
export type OutsideVideo = { source: "ganjing" | "odysee"; id: string; title: string; seconds: number | null; width: number | null; height: number | null; poster: string | null; hls: string | null; embed: string; note: string | null };
export const OUTSIDE_NAME: Record<OutsideVideo["source"], string> = { ganjing: "乾淨世界", odysee: "Odysee" };
