/**
 * 最近幾則「伺服器回的錯誤訊息」（杜杜龍 2026-12-22 回報：收回失敗「找不到這次群發」旁邊卻打綠色勾勾，看起來像成功）。
 * api 丟出錯誤時登記，flashText 顯示同一句話時一律用紅色驚嘆號——不再只靠猜文字裡有沒有「失敗、無法」。
 */
const recent: string[] = [];
export function markErrorText(text: string): void {
  recent.push(text);
  if (recent.length > 30) recent.shift();
}
export const isErrorText = (text: string): boolean => recent.includes(text);
