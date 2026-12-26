/** 逐字稿畫面共用的：網址、狀態、改好以後把新的放回畫面。 */
import { api, errorText, put, refresh } from "@kit/data";
import { flashText } from "@kit/ui";
import type { Speech, SpeechState } from "@shared/speech.ts";
import { clock } from "@shared/time.ts";

/** 哪一份：教材的，或雲端檔案的。 */
export type SpeechOf = { kind: "lesson" | "file"; id: string };
export const speechPath = (p: SpeechOf): string => `/speech/${p.kind}/${encodeURIComponent(p.id)}`;
export const isBusy = (s: SpeechState | undefined): boolean => s === "queued" || s === "work" || s === "wait";
/** 畫面上的時間：和播放器一樣，切成一段的教材從 0:00 開始算。 */
export const stamp = (sec: number, start: number): string => clock(Math.max(0, sec - start));

/** 按了就生效的動作（開始轉、再試、關掉）：做完把最新的樣子放回畫面。 */
export async function act(p: SpeechOf, how: "POST" | "PUT", sub: string, body: object, said = ""): Promise<boolean> {
  try {
    put(speechPath(p), await api<Speech>(how, `${speechPath(p)}${sub}`, body));
    if (said) flashText(said);
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    void refresh(speechPath(p));
    return false;
  }
}
/** 字改過了：播放器上的字幕也要換。 */
export const again = (p: SpeechOf): void => void refresh(speechPath(p), ...(p.kind === "lesson" ? [`/lessons/${encodeURIComponent(p.id)}/captions`] : []));
