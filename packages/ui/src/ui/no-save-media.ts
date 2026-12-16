/**
 * 網頁影片／音檔不給「右鍵另存」（杜杜龍 2026-12-16：播放時按右鍵可以存原始檔，要鎖起來）。
 * 全站所有 <video>／<audio> 一律套這一份：擋右鍵選單、拿掉瀏覽器內建控制列的「下載」與「投放」。
 * 只擋一般操作；要下載請用畫面上的「下載」鈕（儲存櫃只有上傳者本人能按）。
 */
const block = (e: { preventDefault: () => void }) => e.preventDefault();

/** 給 unstable_createElement("video" | "audio", { ...NO_SAVE_MEDIA_PROPS }) 用。 */
export const NO_SAVE_MEDIA_PROPS = { controlsList: "nodownload noremoteplayback", onContextMenu: block } as const;

/** 給自己用 document.createElement 建的 <video> 用。 */
export function lockMediaSave(el: HTMLMediaElement): void {
  el.setAttribute("controlsList", "nodownload noremoteplayback");
  el.addEventListener("contextmenu", block);
}
