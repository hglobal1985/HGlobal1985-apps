/**
 * 一句話的提醒：在畫面中間出現一下就自己消失，不用按。
 *   flashText("已加到清單");  flashText("儲存失敗，請再試一次", "bad");
 * 需要反悔的用 undoBar()，不要兩個都出現。
 */
import { createStore } from "../store/store.ts";
import type { IconName } from "./icon-types.ts";

export type Flash = { id: number; title: string; body?: string; icon: IconName; tone: "good" | "bad" | "plain"; hold: number };
export const flashNow = createStore<Flash | null>(null);
let seq = 0;

export function showFlash({ title, body, icon, tone = "good", holdMs }: { title: string; body?: string; icon?: IconName; tone?: Flash["tone"]; holdMs?: number }): void {
  flashNow.set({ id: ++seq, title, body, tone, icon: icon ?? (tone === "bad" ? "alert-circle" : tone === "plain" ? "information-circle" : "checkmark-circle"), hold: holdMs ?? (body || title.length > 12 ? 1900 : 1200) });
}
export const flashText = (text: string, tone: Flash["tone"] = "good"): void => showFlash({ title: text, tone });
