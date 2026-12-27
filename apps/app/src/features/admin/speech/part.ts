/** 後台逐字稿共用的：網址、狀態的樣子、按了就生效的動作。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, type PillTone } from "@kit/ui";
import { SPEECH_STATE, type SpeechRow, type SpeechState } from "@shared/speech.ts";

export const BASE = "/admin/speech";
/** 要對哪幾支做：點到的、一整組、全部。 */
export type What = { src: string[] } | { by: string; id: string } | { all: true };
export const TONE: Record<SpeechState, PillTone> = { none: "muted", queued: "accent", sound: "muted", work: "accent", wait: "warning", done: "success", failed: "danger", stopped: "muted" };
export const stateText = (r: Pick<SpeechRow, "state" | "first">): string => (r.state === "queued" && r.first ? "排在最前面" : SPEECH_STATE[r.state]);
/** 花錢的那一顆，四個地方說法一樣。 */
export const PAY = { title: "付費馬上轉", sub: "不等每天的免費額度；先看最多多少錢，按同意才會開始" } as const;
export const again = (): Promise<void> => refresh(BASE);
export const hours = (min: number): string => (min >= 90 ? `${Math.round(min / 6) / 10} 小時` : `${min} 分鐘`);

async function send(sub: string, body: object, say: (n: number) => string): Promise<boolean> {
  try {
    const { n } = await api<{ n: number }>("POST", `${BASE}${sub}`, body);
    flashText(say(n));
    void again();
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    void again();
    return false;
  }
}
export const start = (w: What, o: { first?: boolean; again?: boolean } = {}): Promise<boolean> =>
  send("/start", { ...w, ...o }, (n) => (!n ? "都已經轉好了" : o.again ? "重新開始轉了" : o.first ? `${n > 1 ? `${n} 支` : ""}排到最前面了` : `${n > 1 ? `${n} 支` : ""}排進去了，會照順序轉`));
export const stop = (w: What): Promise<boolean> => send("/stop", w, (n) => (n ? `${n > 1 ? `${n} 支` : ""}先停下來了，轉好的部分會留著` : "沒有正在轉的"));
