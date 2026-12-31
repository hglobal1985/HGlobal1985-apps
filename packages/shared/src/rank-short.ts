/**
 * 獎銜的簡稱，只有這一份（杜杜龍 2026-12-28）：執行專才鑽石→EDC、創辦人→F.、全球獎銜→GAR.
 * **只有杜杜龍指定的地方才可以用**（問 AI 的名單、課程頁上台者那一行），其他一律寫完整名稱。**傳統職業不可以套用**（「寰宇系統創辦人」不能變成「寰宇系統F.」）。
 */
export const shortRank = (s: string): string =>
  s.replace(/全球獎銜\s*/g, "GAR.").replace(/執行專才鑽石/g, "EDC").replace(/創辦人/g, "F.").replace(/\s+/g, " ").trim();
/** 「音控、金鑽會主席」→ 一個一個；多個的每秒換一個。 */
export const titlesOf = (s: string): string[] => [...new Set(s.split(/[、，,]/).map((x) => x.trim()).filter(Boolean))];
/** 傳統職業一個一個排成一句（一場最多 50 個字，放不下的後面幾個就不帶）。 */
export const fitJobs = (list: readonly string[], max = 50): string => list.reduce((s, x) => ((s ? `${s}、${x}` : x).length <= max ? (s ? `${s}、${x}` : x) : s), "");
/** 這一場的傳統職業改了，會員資料要變成怎樣：這裡拿掉的一起拿掉、這裡的順序排前面，會員資料裡其他的照舊接在後面。 */
export const jobsAfter = (member: readonly string[], was: readonly string[], next: readonly string[]): string[] => {
  const gone = was.filter((x) => !next.includes(x));
  return [...new Set([...next, ...member.filter((x) => !gone.includes(x))])];
};
