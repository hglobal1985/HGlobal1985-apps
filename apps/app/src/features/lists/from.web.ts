/** 從哪一個網站點進來的：清單主人的「成效」會看到 LINE、Facebook…各佔多少。站內換頁不算。 */
export const cameFrom = (): string => (document.referrer.startsWith(location.origin) ? "" : document.referrer);
