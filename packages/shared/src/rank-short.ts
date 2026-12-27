/**
 * 獎銜的簡稱，只有這一份（杜杜龍 2026-12-10）：創辦人→F.、執行專才鑽石→EDC、全球獎銜→GAR。
 * 只用在地方小的教材列；頭像旁邊的獎銜標籤寫全名。**傳統職業不可以套用**（「寰宇系統創辦人」不能變成「寰宇系統F.」）。
 */
export const shortRank = (s: string): string =>
  s.replace(/全球獎銜/g, "GAR ").replace(/執行專才鑽石/g, "EDC").replace(/創辦人/g, "F.").replace(/\s+/g, " ").trim();
/** 「音控、金鑽會主席」→ 一個一個；多個的每秒換一個。 */
export const titlesOf = (s: string): string[] => [...new Set(s.split(/[、，,]/).map((x) => x.trim()).filter(Boolean))];
