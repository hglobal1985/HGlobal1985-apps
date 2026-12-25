/** 瀏覽器分頁上寫什麼：伺服器第一次畫的、App 換頁時改的都用這一個函式，兩邊才會一樣（頁面名稱在 titles.ts）。 */
export const SITE_NAME = "寰宇行動大學";
/** 沒有名字（短影音那一頁）就只寫站名。 */
export const tabTitle = (title?: string | null): string => (!title || title === SITE_NAME ? SITE_NAME : `${title}｜${SITE_NAME}`);
