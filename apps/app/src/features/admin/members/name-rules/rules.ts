/** 人名關聯規則：系統自己怎麼判斷（只能看），和特殊關聯詞的一行一行怎麼讀（純計算）。規則改了，這裡的說明要一起改（程式在 apps/id/src/members/suggest.ts）。 */
import { norm } from "@shared/text.ts";

export const RULES: { title: string; body: string; eg: string }[] = [
  { title: "名字裡有你打的字", body: "不分全形半形、空白、英文大小寫。寫法完全一樣的排最前面。", eg: "打「采婕」找到曾采婕" },
  { title: "其他寫法、舊名字、夫妻合寫", body: "人名簿登記的其他寫法、改名以前的名字、夫妻寫在一起的稱呼，都算是他。", eg: "打「王老師」找到王範例" },
  { title: "特殊關聯詞", body: "下面自己加的，打其中一個，同一組的都列出來。", eg: "打「Renee」找到謝範例" },
  { title: "寫錯一個字", body: "前面都找不到時，才找有一半以上的字一樣的，並寫「你是指這位嗎」。兩個字的名字要兩個字都對。", eg: "打「增采婕」找到曾采婕" },
];
export const WHERE = "上手白金、上手鑽石、會後會、推薦人、是誰介紹、後台找會員，都照這幾條。";
/** 一行一組，用＝隔開；空行、只有一個名字的那一行不算。 */
export function readRules(text: string): { groups: string[][]; alone: string[] } {
  const groups: string[][] = [];
  const alone: string[] = [];
  for (const line of text.split("\n")) {
    const names = [...new Map(line.split(/[=＝]/).map((x) => x.trim()).filter(Boolean).map((x) => [norm(x), x])).values()];
    if (names.length > 1) groups.push(names);
    else if (names.length) alone.push(names[0]!);
  }
  return { groups, alone };
}
export const writeRules = (groups: readonly (readonly string[])[]): string => groups.map((g) => g.join("＝")).join("\n");
