/** 現在看不看得到畫面、離開時怎麼送出最後一筆（網頁版）。 */
export const hidden = (): boolean => document.hidden;
/** 網頁關掉以後照樣會送到；太舊的瀏覽器沒有這個功能，回 false。 */
export const sendLast = (path: string, body: unknown): boolean => navigator.sendBeacon?.(`/api/v3${path}`, new Blob([JSON.stringify(body)], { type: "application/json" })) ?? false;
