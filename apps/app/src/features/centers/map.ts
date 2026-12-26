/** 導航要打開哪裡：填過地圖網址就用它，沒有就拿地址去找（括號裡的補充說明不放進去）。 */
export const mapOf = (url: string, address: string): string => url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address.replace(/[（(][^）)]*[）)]/g, ""))}`;
