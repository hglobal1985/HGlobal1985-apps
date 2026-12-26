/** 找後台的功能：打一兩個字、講一整句話都可以；常用的排在前面。 */
import { norm } from "../text.ts";
import type { AdminPage } from "./def.ts";

const HALF = 14 * 86_400_000;
/** 一頁有多像：0＝不像。 */
function score(p: AdminPage, q: string, words: readonly string[]): number {
  const title = norm(p.title);
  const says = (p.words ?? "").split(/\s+/).map(norm).filter(Boolean);
  let n = 0;
  if (title === q) n = 100;
  else if (title.includes(q)) n = 70;
  // 講一整句話：「我要改徽章的設定」裡有「徽章」。兩個字以上才算，不然什麼都會中。
  else if (title.length > 1 && q.includes(title)) n = 65;
  for (const s of says) {
    if (s === q) n = Math.max(n, 60);
    else if (s.includes(q)) n = Math.max(n, 40);
    else if (s.length > 1 && q.includes(s)) n = Math.max(n, (title.includes(s) ? 50 : 30) + Math.min(9, s.length));
  }
  if (!n && words.length > 1) {
    const all = `${title} ${says.join(" ")} ${norm(p.hint)}`;
    if (words.every((w) => all.includes(w))) n = 25;
  }
  return n || (q.length > 1 && norm(p.hint).includes(q) ? 15 : 0);
}
export function seekPages(pages: readonly AdminPage[], text: string): AdminPage[] {
  const q = norm(text.replace(/[，。、？！,.?!]/g, " "));
  if (!q) return [];
  const words = text.split(/[\s，。、？！,.?!]+/).map(norm).filter(Boolean);
  return pages
    .map((p) => ({ p, n: score(p, q, words) }))
    .filter((x) => x.n)
    .sort((a, b) => b.n - a.n)
    .map((x) => x.p);
}

/** 常用的排前面：用得多、又是最近用的。兩個星期沒用，分量剩一半。 */
export const oftenOrder = (list: readonly { code: string; n: number; last_at: string }[], now: number): string[] =>
  list
    .map((x) => ({ code: x.code, n: x.n * 0.5 ** ((now - Date.parse(x.last_at)) / HALF) }))
    .sort((a, b) => b.n - a.n)
    .map((x) => x.code);
