/** 一次貼很多句金句：一行一句；前面的編號、項目符號、前後的引號拿掉；和已經有的重複的不加（測試看 tests/admin-quotes.test.ts）。 */
import { norm } from "@shared/text.ts";

export const QUOTE_MAX = 120;
export function linesOf(text: string, had: readonly string[]): string[] {
  const seen = new Set(had.map(norm));
  return text
    .split("\n")
    .map((l) => l.trim().replace(/^(?:\d+\s*[.、)）]|[-*•・])\s*/, "").replace(/^[「『“"]([^」』”"]*)[」』”"]$/, "$1").trim().slice(0, QUOTE_MAX))
    .filter((l) => {
      if (!l || seen.has(norm(l))) return false;
      seen.add(norm(l));
      return true;
    });
}
