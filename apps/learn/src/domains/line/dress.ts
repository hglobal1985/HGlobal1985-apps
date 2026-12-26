/** LINE 卡片跟著節日佈景換顏色（杜杜龍 2026-12-27）。卡片照平常的顏色做（cards.ts），送出去之前才一次換掉，文字和按鈕都不動。 */
import { PLAIN, type SkinId } from "../../shared.ts";
import type { LineMessage } from "./api.ts";

export function dress(list: LineMessage[], skin: SkinId): LineMessage[] {
  if (skin === "classic") return list;
  const [from, to] = [PLAIN.classic, PLAIN[skin]];
  return list.map((m) => (m.type === "flex" ? (JSON.parse((["main", "ink", "line"] as const).reduce((s, k) => s.replaceAll(`"${from[k]}"`, `"${to[k]}"`), JSON.stringify(m))) as LineMessage) : m));
}
