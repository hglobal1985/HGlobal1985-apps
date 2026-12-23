/**
 * 站外影片來源（乾淨世界）查到的資料（杜杜龍 2026-12-23，先給「影片來源測試」頁用）；YouTube、Google 雲端硬碟是拿來比對用的。
 * hls＝行動大學播放器可以直接播的串流（YouTube 沒有這一項，照原本的 YouTube 方式播）；file＝一般影片檔（雲端硬碟，經過我們的伺服器轉送）；兩個都是 null＝這支只能用官方播放器（原因寫在 note）。embed＝官方嵌入播放器網址。
 */
export type OutsideVideo = { source: "ganjing" | "youtube" | "drive"; id: string; title: string; seconds: number | null; width: number | null; height: number | null; poster: string | null; hls: string | null; file?: string | null; /** 對方網站自己產生的字幕（目前只有乾淨世界有）：label＝哪一種，url＝去哪裡拿。 */ captions?: { label: string; url: string } | null; embed: string; /** 上傳日期（乾淨世界）。 */ day?: string | null; note: string | null };
export const OUTSIDE_NAME: Record<OutsideVideo["source"], string> = { ganjing: "乾淨世界", youtube: "YouTube", drive: "Google 雲端硬碟" };
