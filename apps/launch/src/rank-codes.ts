/**
 * 獎銜代碼換成官方英文名稱（串接指令 2026-12-09.11、檢查清單第 62 項，杜杜龍 2026-12-08）。
 * 中央的回應一律是新代碼（Founders_Platinum…）；本站資料庫已由 migration 0187、0188 一次換掉。
 * 這份對照只用在「收到舊代碼時轉成新代碼」（舊版 App 快取、舊網址參數），與中央 src/amway/rank-codes.ts 相同。
 * 不要拿它把代碼轉成顯示文字：中文名稱用 ranks 表（跟中央同步），英文名稱用中央給的 label_en／rank_label_en。
 */
export const RANK_CODE_HISTORY: ReadonlyArray<readonly [string, string]> = [
  ["r03", "Percent_3"],
  ["r06", "Percent_6"],
  ["r09", "Percent_9"],
  ["r12", "Percent_12"],
  ["r12a", "Percent_12_Basic"],
  ["r15", "Percent_15"],
  ["r15b", "Bronze"],
  ["r18", "Percent_18"],
  ["r21", "Percent_21"],
  ["silver", "Silver_Producer"],
  ["gold", "Gold_Producer"],
  ["platinum", "Platinum"],
  ["ruby", "Ruby"],
  ["f_platinum", "Founders_Platinum"],
  ["f_ruby", "Founders_Ruby"],
  ["pearl", "Pearl"],
  ["sapphire", "Sapphire"],
  ["f_sapphire", "Founders_Sapphire"],
  ["emerald", "Emerald"],
  ["f_emerald", "Founders_Emerald"],
  ["diamond", "Diamond"],
  ["f_diamond", "Founders_Diamond"],
  ["exec_diamond", "Executive_Diamond"],
  ["g_exec_diamond", "GAR_Executive_Diamond"],
  ["f_exec_diamond", "Founders_Executive_Diamond"],
  ["g_f_exec_diamond", "GAR_Founders_Executive_Diamond"],
  ["double_diamond", "Double_Diamond"],
  ["g_double_diamond", "GAR_Double_Diamond"],
  ["f_double_diamond", "Founders_Double_Diamond"],
  ["g_f_double_diamond", "GAR_Founders_Double_Diamond"],
  ["triple_diamond", "Triple_Diamond"],
  ["g_triple_diamond", "GAR_Triple_Diamond"],
  ["f_triple_diamond", "Founders_Triple_Diamond"],
  ["g_f_triple_diamond", "GAR_Founders_Triple_Diamond"],
  ["crown", "Crown"],
  ["g_crown", "GAR_Crown"],
  ["f_crown", "Founders_Crown"],
  ["g_f_crown", "GAR_Founders_Crown"],
  ["crown_ambassador", "Crown_Ambassador"],
  ["g_crown_ambassador", "GAR_Crown_Ambassador"],
  ["f_crown_ambassador", "Founders_Crown_Ambassador"],
  ["g_f_crown_ambassador", "GAR_Founders_Crown_Ambassador"],
];

const LEGACY = new Map<string, string>(
  RANK_CODE_HISTORY.flatMap(([old, code]) => {
    const joined = code.replace(/_/g, ""); // 2026-12-09.10 短暫用過的無底線寫法
    return joined === code ? [[old, code] as [string, string]] : [[old, code] as [string, string], [joined, code] as [string, string]];
  }),
);

/** 收到的獎銜代碼轉成現行代碼：舊代碼換成新的，其他原樣（大小寫有分別，不轉小寫）。 */
export function currentRankCode(code: string): string {
  return LEGACY.get(code) ?? code;
}
