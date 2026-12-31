/**
 * 打開第一眼先畫的「名稱那一塊」：和 App 的 TitleBlock（packages/kit/src/content/title-block.tsx）同一個順序、同一份設定（packages/shared/src/title-block.ts）。
 * 改了排法，兩邊要一起改（apps/app/tests/title-block.test.ts 會檢查順序）。
 */
import { lineWidth } from "../../../../../packages/kit/src/ui/fit-line.ts";
import { BELL, bellWord, factWidth, numbersIn, TITLE } from "../../../../../packages/shared/src/title-block.ts";
import { thinDot } from "../../../../../packages/shared/src/text.ts";
import { esc, url } from "../text.ts";
import { type Draw, ic, p } from "./parts.ts";

type Head = {
  facts: readonly string[];
  from: { name: string; href: string } | null;
  /** 日期和時間。 */
  when: string;
  title: string;
  /** 主辦＋地點。 */
  host: string;
  follow: boolean;
  /** 鈴鐺右邊的東西（簡單畫面的「更多」）。 */
  side?: string;
};
/** 這一行大約幾個字寬：樣式照它和螢幕的寬度縮小一點（.ln1），和 App 的 fitLine 同一個算法。 */
const wide = (text: string): string => `--n:${lineWidth(text).toFixed(1)}`;
export function titleBlock(d: Draw, { facts, from, when, title, host, follow, side = "" }: Head): string {
  const cells = facts.map((x) => `<span>${numbersIn(x).map((t, i) => (i % 2 ? `<b>${esc(t)}</b>` : esc(t))).join("")}</span>`).join("");
  const row1 = cells ? `<div class="fts"><div class="ft ln1 m" style="--n:${factWidth(facts).toFixed(1)};--x:${(facts.length - 1) * (TITLE.fact * 2 + 1)}px">${cells}</div></div>` : "";
  const name = from ? (from.href ? `<a class="ac hf c1" href="${esc(url(from.href))}">${esc(thinDot(from.name))}</a>` : `<span class="c1">${esc(thinDot(from.name))}</span>`) : "";
  const row2 = name || when ? `<div class="f fw ln1 m" style="${wide([from?.name, when].filter(Boolean).join("・"))}">${name}${when ? `<span class="c1">${esc(thinDot(from ? `・${when}` : when))}</span>` : ""}</div>` : "";
  const bell = `<span class="bel">${ic(d, follow ? BELL.on : BELL.off, BELL.icon)}<b>${bellWord(follow)}</b></span>`;
  const main = `<div class="hw"><h1 class="th c1" style="${wide(title)}">${esc(thinDot(title))}</h1>${p("t5 m c1", host)}</div>`;
  // 鈴鐺在最上面兩排的右邊；上面不到兩排的，在整塊的右邊（和 App 一樣）。
  const beside = (inner: string, two = "") => `<div class="f hr${two}"><div class="g hb">${inner}</div><div class="f">${bell}${side}</div></div>`;
  return row1 && row2 ? `<div class="hb">${beside(row1 + row2, " tk")}${main}</div>` : beside(row1 + row2 + main);
}
