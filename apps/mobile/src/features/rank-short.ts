/**
 * 獎銜／職稱英文簡稱（唯一一份；杜杜龍 2026-12-10）：
 * 「全球獎銜」→「GAR」、「創辦人」→「F.」、「執行專才鑽石」→「EDC」
 * （創辦人鑽石 → F.鑽石；全球獎銜雙鑽石 → GAR 雙鑽石；全球獎銜創辦人執行專才鑽石 → GAR F.EDC）。
 * 用在課程「列表」與教材列的上台者、會員資料的獎銜選單（括號附簡稱）；會員頭像右邊的獎銜標籤仍顯示完整名稱，不要套用。
 */
export const shortRank = (s: string) =>
  s
    .replace(/全球獎銜/g, "GAR ")
    .replace(/執行專才鑽石/g, "EDC")
    .replace(/創辦人/g, "F.")
    .replace(/GAR\s+/g, "GAR ")
    .trim();

/** 獎銜選單用：完整名稱後面括號附上簡稱（沒有簡稱就只顯示完整名稱）。 */
export const rankWithShort = (s: string) => {
  const t = shortRank(s);
  return t && t !== s.trim() ? `${s}（${t}）` : s;
};
