/**
 * 【系列自動命名規則：唯一一份】（杜杜龍 2026-12-09「這一套自動命名規則，系列卡上拉選單共用」）
 * 「子課程網址最末端」（`short-link-row.tsx` 的 `TAIL_MODES`）與「系列上拉選單的標題」（`SHEET_TITLE_MODES`）用同一組選項名稱：
 * 依序數字／活動年份／活動年月／活動年月日。要改名稱或新增方式只改這裡。
 */
export type NamingMode = "number" | "year" | "month" | "day";
export const NAMING_MODES: { key: NamingMode; label: string }[] = [
  { key: "number", label: "依序數字" },
  { key: "year", label: "活動年份" },
  { key: "month", label: "活動年月" },
  { key: "day", label: "活動年月日" },
];
export const namingLabel = (k: NamingMode) => NAMING_MODES.find((x) => x.key === k)?.label ?? NAMING_MODES[0]!.label;

/** 上拉選單標題的存法（`series_settings.sheet_title`）：活動年月日沿用舊值 "date"；最後一種＝教材名稱（網址那邊的「自訂」在這裡是教材名稱）。 */
export type SheetTitleMode = "number" | "year" | "month" | "date" | "name";
const SHEET_EXAMPLE: Record<NamingMode, string> = { number: "第1梯、第2梯", year: "2026", month: "2026年11月", day: "2026/11/15" };
export const SHEET_TITLE_MODES: { key: SheetTitleMode; label: string; example: string }[] = [
  ...NAMING_MODES.map((x) => ({ key: (x.key === "day" ? "date" : x.key) as SheetTitleMode, label: x.label, example: SHEET_EXAMPLE[x.key] })),
  { key: "name", label: "教材名稱", example: "課程名稱" },
];
export const sheetTitleMode = (k: SheetTitleMode) => SHEET_TITLE_MODES.find((x) => x.key === k) ?? SHEET_TITLE_MODES[3]!;
