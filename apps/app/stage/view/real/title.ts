/**
 * 打開第一眼先畫的「名稱那一塊」：和 App 的 TitleBlock（packages/kit/src/content/title-block.tsx）同一個順序、同一份設定（packages/shared/src/title-block.ts）。
 * 改了排法，兩邊要一起改（apps/app/tests/title-block.test.ts 會檢查順序）。
 */
import { BELL, bellWord, numbersIn, TITLE } from "../../../../../packages/shared/src/title-block.ts";
import { esc, url } from "../text.ts";
import { type Draw, ic, p } from "./parts.ts";

type Head = {
  from: { name: string; href: string } | null;
  title: string;
  /** 時間地點。 */
  note: string;
  facts: readonly string[];
  follow: boolean;
  /** 鈴鐺右邊的東西（簡單畫面的「更多」）。 */
  side?: string;
};
export function titleBlock(d: Draw, { from, title, note, facts, follow, side = "" }: Head): string {
  const up = from ? `<div class="t5 fw">${from.href ? `<a class="ac hf" href="${esc(url(from.href))}">${esc(from.name)}</a>` : `<span class="m">${esc(from.name)}</span>`}</div>` : "";
  const when = note ? `<div class="f" style="gap:6px">${ic(d, "calendar-outline", TITLE.noteIcon, "var(--ac)")}${p("t5", note)}</div>` : "";
  const bell = `<span class="bel">${ic(d, follow ? BELL.on : BELL.off, BELL.icon)}<b>${bellWord(follow)}</b></span>`;
  const cells = facts.map((x) => `<span>${numbersIn(x).map((t, i) => (i % 2 ? `<b>${esc(t)}</b>` : esc(t))).join("")}</span>`).join("");
  return `<div class="hb"><div class="f hr"><div class="g hw">${up}<h1 class="th">${esc(title)}</h1>${when}</div>${bell}${side}</div>${cells ? `<div class="ft"><div class="t5 m">${cells}</div></div>` : ""}</div>`;
}
