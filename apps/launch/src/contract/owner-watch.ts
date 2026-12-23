/**
 * 前後端共用的資料格式：重複影片（設定 › 重複影片）、主動提醒（設定 › 主動提醒）。
 * 杜杜龍 2026-12-23：「下次遇到重複的，一樣上架，但是後台有一個管理頁面，讓我手動決定」「只要有發生，要主動透過站內的聊天通知我」。
 */

/** 重複影片的一邊。source＝影片來源；seconds＝影片原始長度（查不到＝0）；video＝影片編號；watch＝原網站的網址。 */
export type VideoDupSide = { id: string; title: string; courseId: string; courseTitle: string; source: "youtube" | "ganjing"; video: string; videoTitle: string; seconds: number; cover: string; watch: string; sharer: string; eventDate: string | null; comments: number; likes: number; extras: number };
/** why：same 影片編號一樣、stills 片長和三張畫面一樣、title 標題與片長一樣。 */
export type VideoDup = { id: string; why: "same" | "stills" | "title"; a: VideoDupSide; b: VideoDupSide; at: string };
/** 決定過的：both 兩支都保留（可以改回來重新決定）、merged 已合併（不能復原）。 */
export type VideoDupDone = { id: string; status: "both" | "merged"; note: string; at: string };
export type VideoDupPage = { open: VideoDup[]; done: VideoDupDone[] };
export const VIDEO_DUP_WHY: Record<VideoDup["why"], string> = { same: "同一支影片放在兩門課", stills: "片長和畫面都一樣（同一支影片上傳兩次）", title: "標題和片長都一樣" };

/** 主動提醒的一種：n＝目前有幾件；off＝不通知；live＝要超級管理員打開 App 時才查得到（要用他本人的登入向會員中心查）。 */
export type WatchItem = { kind: string; group: "decide" | "quota" | "error"; label: string; desc: string; link: string; live: boolean; n: number; note: string; off: boolean; checkedAt: string | null };
export type WatchPage = { items: WatchItem[]; /** 原本就會通知、不歸這一頁管的。 */ already: { label: string; desc: string; link: string }[] };
export const WATCH_GROUPS: { key: WatchItem["group"]; label: string; desc: string }[] = [
  { key: "decide", label: "等你決定", desc: "重複、待合併、待綁定的建議" },
  { key: "quota", label: "額度", desc: "AI、音檔、縮圖的額度用完或快用完" },
  { key: "error", label: "異常", desc: "同步失敗、轉文字失敗、備份沒有更新…" },
];
