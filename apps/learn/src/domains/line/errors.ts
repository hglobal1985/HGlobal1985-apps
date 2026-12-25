/** 存不成的原因：收件匣記「E03|說明」，回覆給他看的是 LK-E03-訊息編號後 6 碼（中文說明），可以複製給管理員查是哪一則。 */
export const REASONS: Record<string, string> = {
  E01: "沒有可以存放的雲端檔案（獎銜還沒到）",
  E02: "LINE 已經不保留這個檔案",
  E03: "檔案超過單檔上限",
  E04: "雲端檔案空間已滿",
  E05: "向 LINE 讀取檔案失敗或逾時（系統會自動再試）",
  E06: "這種訊息不支援",
  E07: "會員中心暫時沒有回應（系統會自動再試）",
  E08: "網址格式不正確",
  E09: "存檔時發生錯誤",
  E99: "沒有預期到的錯誤",
};
export const coded = (code: string, why: string): string => `${code}|${why}`.slice(0, 300);
export const split = (note: string): { code: string; why: string } => (/^E\d\d\|/.test(note) ? { code: note.slice(0, 3), why: note.slice(4) } : { code: "", why: note });
export const tagOf = (code: string, message = ""): string => `LK-${code || "E99"}${message ? `-${message.slice(-6)}` : ""}（${REASONS[code] ?? REASONS.E99}）`;
