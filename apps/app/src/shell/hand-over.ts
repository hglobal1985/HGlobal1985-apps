/** 手機 App 沒有伺服器先畫的那一層，不用交棒（網頁版在 hand-over.web.ts）。 */
export const handOver = (): undefined => undefined;
/** 伺服器先畫的那一層還蓋著嗎。 */
export const covered = (): boolean => false;
