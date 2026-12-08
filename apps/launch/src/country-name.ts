/**
 * 國碼補中文（杜杜龍 2026-12-08「國碼我看不懂要補上中文」）：統計分析裡的國家／地區一律顯示「台灣（TW）」這種格式。
 * 用執行環境內建的地區名稱（繁體中文）；查不到時用下面的備用表；連備用表都沒有就照原本的代碼。
 */
const names = (() => {
  try {
    return new Intl.DisplayNames(["zh-Hant-TW"], { type: "region" });
  } catch {
    return null;
  }
})();

const FALLBACK: Record<string, string> = { TW: "台灣", US: "美國", JP: "日本", HK: "香港", MO: "澳門", CN: "中國", SG: "新加坡", MY: "馬來西亞", KR: "韓國", TH: "泰國", VN: "越南", PH: "菲律賓", ID: "印尼", AU: "澳洲", NZ: "紐西蘭", CA: "加拿大", GB: "英國", DE: "德國", FR: "法國", NL: "荷蘭", BE: "比利時", PL: "波蘭", IE: "愛爾蘭", SE: "瑞典", FI: "芬蘭", IN: "印度", XX: "未知", T1: "Tor 匿名網路" };

/** 「TW」→「台灣（TW）」；空白＝（未知）；不是兩碼的照原樣。 */
export function countryLabel(code: string | null | undefined): string {
  const raw = (code ?? "").trim();
  if (!raw) return "（未知）";
  const c = raw.toUpperCase();
  if (!/^[A-Z][A-Z0-9]$/.test(c)) return raw;
  let n: string | undefined;
  if (c !== "XX" && c !== "T1") {
    try {
      const v = names?.of(c);
      if (v && v !== c) n = v;
    } catch {
      /* 不是有效的地區代碼 */
    }
  }
  n = n ?? FALLBACK[c];
  return n ? `${n}（${c}）` : c;
}
