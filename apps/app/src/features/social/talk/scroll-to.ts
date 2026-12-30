/** 把畫面捲到某一塊（手機 App 版還沒有這個動作；網頁版是 scroll-to.web.ts）。 */
export const scrollTo = (_id: string, _where: "top" | "middle"): void => undefined;
/** 已經捲過頭了才捲回那一塊的最前面（還看得到的不動）。 */
export const toTop = (_id: string): void => undefined;
