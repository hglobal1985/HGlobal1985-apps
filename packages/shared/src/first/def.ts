/**
 * 打開某一頁要先拿的資料（/api/v3 的網址）。
 * 伺服器先畫第一個畫面時直接塞進頁面、App 換頁時按下去就先抓，兩邊用同一份，畫面才不會先空白再出現。
 * 只放「一打開就看得到」的，最多三支；其他的等畫面出來再抓。
 */
export type First = readonly [page: string, paths: (p: Record<string, string>, q: URLSearchParams) => readonly (string | false | null | undefined)[]];
export type Firsts = readonly First[];
