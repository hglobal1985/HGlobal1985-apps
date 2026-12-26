/**
 * 全站同一時間只有一個在出聲：影片、短影音、聲音檔、相簿影片、朗讀，開始播之前都先來這裡登記。
 *   const done = takeVoice("course", () => player.pause());  開始播。別的正在播的會先被請停。
 *   done();                                                  播完了，或離開那一頁。
 * 只是暫停不用叫 done：播放器還開著，背景音樂不要搶著回來。背景音樂自己不登記，它看 useVoice() 讓開。
 * 正在收音（用說的、錄音）、編輯畫面裡的小播放器：用 useQuiet(正在收音或在播)，只請背景音樂讓開，不動別的播放器。
 */
import { useEffect } from "react";
import { createStore } from "../store/store.ts";

type Holder = { who: string; stop: () => void };
const now = createStore<Holder | null>(null);

export function takeVoice(who: string, stop: () => void): () => void {
  const me: Holder = { who, stop };
  const old = now.get();
  now.set(me);
  // 同一個播放器換下一支不用停自己。
  if (old && old.who !== who) old.stop();
  return () => {
    if (now.get() === me) now.set(null);
  };
}
/** 現在是誰在出聲；沒有人就是 null。 */
export const useVoice = (): string | null => now.use((x) => x?.who ?? null);
export const voiceNow = (): string | null => now.get()?.who ?? null;

const quiet = createStore(0);
export function useQuiet(on: boolean): void {
  useEffect(() => {
    if (!on) return;
    quiet.set((n) => n + 1);
    return () => quiet.set((n) => n - 1);
  }, [on]);
}
/** 現在有沒有人請背景音樂安靜。 */
export const useHushed = (): boolean => quiet.use((n) => n > 0);
