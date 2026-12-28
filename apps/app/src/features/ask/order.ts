/**
 * 「問 AI」名單的洗牌號碼（杜杜龍 2026-12-28：每一次進名單頁都重新隨機排）。
 * 換到主選單別的地方、重新按「AI」就換一個；點進某一位聊完退回來不換，才能停在原本的位置。
 */
import { createStore, tabKv } from "@kit/store";
import { tabNow } from "@/shell/slots.ts";

const KEY = "hg_ai_order";
const roll = (): number => 1 + Math.floor(Math.random() * 0x7fffffff);
const seed = createStore(Number(tabKv.get(KEY)) || roll());
const keep = () => tabKv.set(KEY, String(seed.get()));
keep();
export function reshuffle(): void {
  seed.set(roll());
  keep();
}
tabNow.subscribe(reshuffle);
export const useAiOrder = (): number => seed.use();
