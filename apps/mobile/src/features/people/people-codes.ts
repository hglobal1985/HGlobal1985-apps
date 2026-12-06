/**
 * 個人頁網址代碼 → 這個人是誰（只放記憶體，這次開啟 App 期間有效；不存任何資料）。
 * 從「認識他」進個人頁後網址列會換成 /TW9475831 這類網址；按上一頁回來時直接用這份記憶，不必再向中央查一次編號
 * （杜杜龍 2026-12-06 回報：按上一頁變成找不到網址）。
 */
const known = new Map<string, string>();
export const rememberPerson = (code: string, query: string) => void known.set(code.toLowerCase(), query);
export const recallPerson = (code: string): string | undefined => known.get(code.toLowerCase());

