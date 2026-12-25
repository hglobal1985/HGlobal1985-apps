/**
 * 同音：中文字換成讀音的代號（不管聲調；ㄓㄗ、ㄔㄘ、ㄕㄙ、ㄣㄥ 當成一樣），語音把「益之源」聽成「一支援」也找得到。
 * 一個字一個字換、算過就記住：整份目錄不到三千個不同的字，之後都只是查表。
 */
import { pinyin } from "pinyin-pro";

const ids = new Map<string, number>();
const idOf = (s: string): number => ids.get(s) ?? (ids.set(s, ids.size + 1), ids.size);
/** 近音當成一樣：翹舌＝平舌、前後鼻音相同、ü＝u。 */
export const plain = (s: string): string => s.replace(/[üv]/g, "u").replace(/^(zh|ch|sh)/, (m) => m[0]!).replace(/([aei])ng$/, "$1n");
const chars = new Map<string, number>();
const isZh = (ch: string): boolean => ch >= "\u3400" && ch <= "\u9fff";
function charSound(ch: string): number {
  let n = chars.get(ch);
  if (n === undefined) chars.set(ch, (n = idOf(plain(pinyin(ch, { toneType: "none", v: true }).trim().toLowerCase()))));
  return n;
}
/** 文字 → 讀音代號；英數字連在一起的算一個音，標點和空白用 0 隔開（不會跨過去配在一起）。 */
export function soundsOf(text: string): number[] {
  const out: number[] = [];
  for (const [part] of text.normalize("NFKC").toLowerCase().matchAll(/[\u3400-\u9fff]|[a-z0-9]+|[^\u3400-\u9fffa-z0-9]+/g)) {
    if (part.length === 1 && isZh(part)) out.push(charSound(part));
    else if (/[a-z0-9]/.test(part)) out.push(idOf(`#${part}`));
    else if (out.length && out.at(-1) !== 0) out.push(0);
  }
  return out;
}
/** q 有沒有出現在 s 裡，最多差 k 個（多一個、少一個、換一個都算一個）。 */
export function near<T>(s: ArrayLike<T>, q: readonly T[], k: number): boolean {
  const m = q.length;
  if (!m) return false;
  if (!k) {
    outer: for (let i = 0; i + m <= s.length; i++) {
      for (let j = 0; j < m; j++) if (s[i + j] !== q[j]) continue outer;
      return true;
    }
    return false;
  }
  let prev = Array.from({ length: m + 1 }, (_, i) => i);
  for (let x = 0; x < s.length; x++) {
    const cur = [0];
    for (let i = 1; i <= m; i++) cur[i] = Math.min(prev[i]! + 1, cur[i - 1]! + 1, prev[i - 1]! + (q[i - 1] === s[x] ? 0 : 1));
    if (cur[m]! <= k) return true;
    prev = cur;
  }
  return false;
}
/** 問句裡的虛詞不拿去比讀音。 */
const LIGHT = /有沒有|怎麼樣|怎麼辦|怎麼|怎樣|如何|請問|想知道|想要|我要|我想|可以|哪裡|為什麼|什麼|為何|嗎|呢|吧|啊|呀|的|了/g;
export function dropLight(q: string): string {
  const t = q.replace(LIGHT, " ").replace(/\s+/g, " ").trim();
  return t.length >= 2 ? t : q;
}
