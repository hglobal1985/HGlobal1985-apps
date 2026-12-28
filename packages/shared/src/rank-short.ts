/**
 * 獎銜的簡稱，只有這一份（杜杜龍 2026-12-28）：執行專才鑽石→EDC、創辦人→F.、全球獎銜→GAR.
 * **只有杜杜龍指定的地方才可以用**（問 AI 的名單、課程頁上台者那一行），其他一律寫完整名稱。**傳統職業不可以套用**（「寰宇系統創辦人」不能變成「寰宇系統F.」）。
 */
export const shortRank = (s: string): string =>
  s.replace(/全球獎銜\s*/g, "GAR.").replace(/執行專才鑽石/g, "EDC").replace(/創辦人/g, "F.").replace(/\s+/g, " ").trim();
/** 「音控、金鑽會主席」→ 一個一個；多個的每秒換一個。 */
export const titlesOf = (s: string): string[] => [...new Set(s.split(/[、，,]/).map((x) => x.trim()).filter(Boolean))];
