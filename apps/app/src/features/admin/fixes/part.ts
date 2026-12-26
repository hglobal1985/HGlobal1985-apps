/** 改錯字審核共用的：網址、按下去以後做什麼。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";
import type { SpeechFixRow, SpeechTerm } from "@shared/speech.ts";

export const FIXES = "/admin/fixes";
const again = () => refresh(FIXES, "/admin/today", "/admin/glossary");
export async function decide(id: string, body: { ok: boolean; after?: string; terms?: SpeechTerm[] }): Promise<boolean> {
  try {
    const { undo } = await api<{ row: SpeechFixRow; undo: UndoInfo | null }>("POST", `${FIXES}/${id}`, body);
    void again();
    if (undo) undoBar(undo, again);
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    void again();
    return false;
  }
}
/** 請 AI 再看一次裡面有沒有專有名詞。 */
export async function look(id: string): Promise<void> {
  try {
    await api("POST", `${FIXES}/${id}/again`);
    flashText("AI 再看一次了，等一下回來看");
  } catch (e) {
    flashText(errorText(e), "bad");
  }
  void refresh(FIXES);
}
/** 打開那一頁，從這一秒開始。 */
export const atSec = (path: string, sec: number): string => `${path}${path.includes("?") ? "&" : "?"}t=${Math.max(0, Math.floor(sec))}`;
export const termKey = (t: SpeechTerm): string => `${t.wrong}>${t.right}`;
