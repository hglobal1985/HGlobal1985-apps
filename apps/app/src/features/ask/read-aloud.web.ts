/** 「聽回答」：用手機自己的聲音唸出來，不花錢。一次只有一個在出聲，唸的時候背景音樂、影片都會先讓開。 */
import { useEffect } from "react";
import { takeVoice } from "@kit/feel";
import { onAway } from "@kit/feel/away.web.ts";
import { createStore } from "@kit/store";

const saying = createStore<string | null>(null);
let done: (() => void) | null = null;
let turn = 0;
export const canRead = (): boolean => typeof window !== "undefined" && "speechSynthesis" in window;

export function stopReading(): void {
  if (!saying.get()) return;
  turn++;
  window.speechSynthesis.cancel();
  done?.();
  done = null;
  saying.set(null);
}
/** 一句一句唸：整段一次給，有些手機唸到一半會自己停掉。 */
export function readAloud(id: string, text: string): void {
  stopReading();
  const mine = ++turn;
  const says = (text.match(/[^。！？!?；\n]+[。！？!?；]*/g) ?? []).map((x) => x.trim()).filter(Boolean);
  done = takeVoice("read", stopReading);
  saying.set(id);
  const voice = window.speechSynthesis.getVoices().find((v) => /^zh[-_](TW|Hant)/i.test(v.lang));
  const next = (i: number): void => {
    if (mine !== turn) return;
    if (i >= says.length) return stopReading();
    const u = new SpeechSynthesisUtterance(says[i]);
    u.lang = "zh-TW";
    if (voice) u.voice = voice;
    u.onend = () => next(i + 1);
    u.onerror = () => mine === turn && stopReading();
    window.speechSynthesis.speak(u);
  };
  next(0);
}
// 離開 App 就停，和背景音樂一樣。
onAway((away) => {
  if (away) stopReading();
});
/** 有沒有哪一則正在唸（聊天室固定放一顆「停止唸」）。 */
export const useAnyReading = (): boolean => saying.use((x) => x !== null);
/** 這一則正在唸嗎；離開這個畫面就停。 */
export function useReading(id: string): boolean {
  const on = saying.use((x) => x === id);
  // 只停自己那一則：換去唸另一則時，舊的那一列不可以把新的也停掉。
  useEffect(() => () => void (saying.get() === id && stopReading()), [id]);
  return on;
}
