/**
 * LINE 裡的按鈕卡片（Flex Message）。文字最精簡、只寫重點和結果、正面表述，不放小字備註。
 * 按下按鈕，聊天室出現的字和按鈕上的一樣。
 */
import { LEVEL_PICKS, type LevelTitles, type LockerLevel, levelText } from "../../shared.ts";
import type { LineMessage } from "./api.ts";
import { type Offer, offerTitle } from "./poster.ts";
import { undoLabel } from "./summary.ts";

const GREEN = "#0C603C";
const INK = "#123B2A";
const LINE = "#CFE0D6";
type Part = Record<string, unknown>;
export type Button = { label: string; data: string; main?: boolean };

const text = (t: string, o: Part = {}): Part => ({ type: "text", text: t.slice(0, 300) || " ", wrap: true, ...o });
const bold = (t: string, margin = "sm"): Part => text(t, { size: "md", weight: "bold", color: INK, margin });
const button = (b: Button): Part => ({ type: "button", style: b.main ? "primary" : "secondary", ...(b.main ? { color: GREEN } : {}), height: "sm", action: { type: "postback", label: b.label.slice(0, 40), data: b.data.slice(0, 300), displayText: b.label.slice(0, 300) } });
const box = (contents: Part[], o: Part = {}): Part => ({ type: "box", layout: "vertical", spacing: "sm", paddingAll: "14px", contents, ...o });
/** 整張卡片：綠色標題、內容、下面的按鈕。 */
function card(alt: string, title: string, body: Part[], buttons: Button[]): LineMessage {
  return {
    type: "flex", altText: alt.slice(0, 400),
    contents: {
      type: "bubble", size: "mega",
      ...(title ? { header: box([text(title, { size: "md", weight: "bold", color: "#FFFFFF" })], { backgroundColor: GREEN }) } : {}),
      ...(body.length ? { body: box(body) } : {}),
      ...(buttons.length ? { footer: box(buttons.map(button), { paddingAll: "12px" }) } : {}),
    },
  };
}
/** 一排一樣大的格子：圖示在上、字在下，放得下就同一列。 */
type Tile = { icon: string; title: string; data: string; /** 按了以後聊天室出現的字。 */ say: string };
const tiles = (list: Tile[], size: "xs" | "md"): Part => ({
  type: "box", layout: "horizontal", spacing: size === "xs" ? "xs" : "sm", margin: "sm",
  contents: list.map((t) => ({
    type: "box", layout: "vertical", flex: 1, spacing: "xs", paddingTop: "10px", paddingBottom: "10px", paddingStart: "2px", paddingEnd: "2px", cornerRadius: "12px", borderWidth: "1px", borderColor: LINE, backgroundColor: "#FFFFFF", justifyContent: "center",
    action: { type: "postback", label: t.title.slice(0, 20), data: t.data.slice(0, 300), displayText: t.say.slice(0, 300) },
    contents: [...(t.icon ? [text(t.icon, { size: size === "xs" ? "lg" : "xl", align: "center" })] : []), text(t.title, { size, weight: "bold", color: INK, align: "center" })],
  })),
});

/** 存好以後那一張：稱呼和鼓勵、存了幾個、要不要上架、開放給誰看、收回。 */
export function savedCard(o: {
  undo: string; kinds: string[]; days: number; greet: string; lines: string[]; offers: Offer[]; center: string; titles?: LevelTitles;
  /** 問要給誰看（now＝他自己設過預設，寫出現在是什麼）；fixed＝固定的，只說不問（寰宇創辦人）。 */
  who: { now?: LockerLevel } | { fixed: LockerLevel; badge: string | null };
}): LineMessage {
  const body: Part[] = [text(o.greet, { size: "md", color: INK }), ...o.lines.map((t) => bold(t))];
  const rule: Part = { type: "separator", margin: "md" };
  const [first] = o.offers;
  if (first) {
    const many = o.offers.length > 1;
    body.push(rule, bold(many ? `要上架這 ${o.offers.length} 張嗎？` : `要上架「${offerTitle(first, o.center)}」嗎？`, "md"), ...(many ? o.offers.map((f) => text(`・${offerTitle(f, o.center)}`, { size: "sm", color: INK })) : []));
    body.push(button(many ? { label: `全部上架（${o.offers.length} 張）`, data: `a=pa&b=${first.batch}`, main: true } : { label: first.kind === "schedule" ? `上架成 ${Number(first.month.slice(5))} 月課表` : "上架成中心 EDM", data: `a=p&o=${first.id}`, main: true }));
  }
  body.push(rule);
  if ("fixed" in o.who) {
    const x = levelText(o.who.fixed, o.titles);
    body.push({ type: "box", layout: "horizontal", spacing: "sm", margin: "md", alignItems: "center", contents: [o.who.badge ? { type: "image", url: o.who.badge, size: "24px", aspectMode: "fit", aspectRatio: "1:1", flex: 0 } : text(x.emoji, { size: "md", flex: 0 }), text(`開放給：${x.title}`, { size: "sm", color: INK, flex: 1 })] });
  } else {
    body.push(bold(o.who.now ? `現在是「${levelText(o.who.now, o.titles).title}」，要改給誰看？` : "你要開放給誰看？", "md"));
    body.push(tiles(LEVEL_PICKS.map((l) => { const x = levelText(l, o.titles); return { icon: x.emoji, title: x.title, data: `a=lv&l=${l}&id=${o.undo}`, say: `誰看得到：${x.title}` }; }), "xs"));
  }
  return card(first ? "要上架嗎？" : `已上傳成功：${o.lines[0]?.replace(/^✅\s*/, "") ?? ""}`, "✅ 已上傳成功", body, [{ label: `收回${undoLabel(o.kinds)}（${o.days}天內）`, data: `a=u&id=${o.undo}` }]);
}
/** 上架好了：上架了什麼、收回上架。 */
export const publishedCard = (o: { undo: string; days: number; greet: string; lines: string[]; title: string }): LineMessage =>
  card(`已上架：${o.lines[0]?.replace(/^✅\s*/, "") ?? ""}`, o.title, [...(o.greet ? [text(o.greet, { size: "md", color: INK })] : []), ...o.lines.map((t) => bold(t))], [{ label: `收回上架（${o.days}天內）`, data: `a=u&id=${o.undo}` }]);
/** 收回了：按錯可以再放回來。 */
export const backCard = (lines: string[], again: Button | null): LineMessage => card(lines[0] ?? "", "", lines.map((t) => bold(t, "none")), again ? [again] : []);
/** 小編專區：一個問題、一排按鈕。 */
export const askCard = (title: string, greet: string, question: string, list: Tile[]): LineMessage => card(question, title, [...(greet ? [text(greet, { size: "md", color: INK })] : []), bold(question, greet ? "md" : "none"), tiles(list, "md")], []);
