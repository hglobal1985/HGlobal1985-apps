/**
 * 獎銜的代碼、英文名、簡稱。
 * 代碼＝官方英文名，字和字中間用「_」（Founders_Platinum）。以前用過的兩種寫法（f_platinum、FoundersPlatinum）
 * 別的 App 可能還留著，所以送進來時照收；會員中心回出去的一律是現在的代碼。
 */
const HISTORY: readonly (readonly [string, string])[] = [
  ["r03", "Percent_3"], ["r06", "Percent_6"], ["r09", "Percent_9"], ["r12", "Percent_12"], ["r12a", "Percent_12_Basic"], ["r15", "Percent_15"], ["r15b", "Bronze"], ["r18", "Percent_18"], ["r21", "Percent_21"],
  ["silver", "Silver_Producer"], ["gold", "Gold_Producer"], ["platinum", "Platinum"], ["ruby", "Ruby"], ["f_platinum", "Founders_Platinum"], ["f_ruby", "Founders_Ruby"],
  ["pearl", "Pearl"], ["sapphire", "Sapphire"], ["f_sapphire", "Founders_Sapphire"], ["emerald", "Emerald"], ["f_emerald", "Founders_Emerald"], ["diamond", "Diamond"], ["f_diamond", "Founders_Diamond"],
  ["exec_diamond", "Executive_Diamond"], ["g_exec_diamond", "GAR_Executive_Diamond"], ["f_exec_diamond", "Founders_Executive_Diamond"], ["g_f_exec_diamond", "GAR_Founders_Executive_Diamond"],
  ["double_diamond", "Double_Diamond"], ["g_double_diamond", "GAR_Double_Diamond"], ["f_double_diamond", "Founders_Double_Diamond"], ["g_f_double_diamond", "GAR_Founders_Double_Diamond"],
  ["triple_diamond", "Triple_Diamond"], ["g_triple_diamond", "GAR_Triple_Diamond"], ["f_triple_diamond", "Founders_Triple_Diamond"], ["g_f_triple_diamond", "GAR_Founders_Triple_Diamond"],
  ["crown", "Crown"], ["g_crown", "GAR_Crown"], ["f_crown", "Founders_Crown"], ["g_f_crown", "GAR_Founders_Crown"],
  ["crown_ambassador", "Crown_Ambassador"], ["g_crown_ambassador", "GAR_Crown_Ambassador"], ["f_crown_ambassador", "Founders_Crown_Ambassador"], ["g_f_crown_ambassador", "GAR_Founders_Crown_Ambassador"],
];
const OLD = new Map(HISTORY.flatMap(([first, code]) => [[first, code] as const, [code.replace(/_/g, ""), code] as const]));

/** 以前的寫法 → 現在的代碼；本來就是現在的、或不認得的，原樣回去。 */
export const rankCode = (code: string): string => OLD.get(code) ?? code;

/** 給人看的英文名：Founders Platinum、12% Basic；「無」是 null。 */
export function rankEnglish(code: string | null): string | null {
  if (!code || code === "none") return null;
  const p = /^Percent_(\d+)((?:_\w+)?)$/.exec(code);
  return p ? `${p[1]}%${(p[2] ?? "").replace(/_/g, " ")}` : code.replace(/_/g, " ");
}

/** 獎銜和傳統職業的簡稱（杜杜龍 2026-12-11 指定，每一款 App 都一樣）。只拿來顯示，存的一律是代碼或完整名稱。 */
export const shortRank = (s: string): string => s.replace(/全球獎銜/g, "GAR ").replace(/執行專才鑽石/g, "EDC").replace(/創辦人/g, "F.").replace(/\s+/g, " ").trim();

/** 白金：看得到自己團隊的門檻。 */
export const PLATINUM = "Platinum";
