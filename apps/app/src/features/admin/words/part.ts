/** 關鍵字這幾個畫面共用的：網址、送出一個決定（先改畫面、五秒內可以復原）。 */
import { api, errorText, mutate, refresh } from "@kit/data";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";
import type { WordRow, WordsPage } from "@shared/words.ts";

export const WORDS = "/admin/words";
export type Act = { act: "on" | "off" | "into" | "split" | "all"; word?: string; to?: string };
const all = () => refresh(WORDS, "/admin/audience");

/** 畫面馬上變成的樣子；併、拆要等伺服器算，這裡先不動。 */
const change = (a: Act) => (p: WordsPage): WordsPage => {
  const set = (hit: (r: WordRow) => boolean, state: WordRow["state"]) => ({ ...p, rows: p.rows.map((r) => (hit(r) ? { ...r, state } : r)) });
  if (a.act === "all") return set((r) => r.state === "new", "on");
  if (a.act === "on" || a.act === "off") return set((r) => r.word === a.word, a.act);
  if (a.act === "into") return { ...p, rows: p.rows.filter((r) => r.word !== a.word) };
  return p;
};
export async function decide(a: Act): Promise<boolean> {
  try {
    const { undo } = await mutate<WordsPage, { undo: UndoInfo }>(WORDS, change(a), () => api("POST", WORDS, a));
    undoBar(undo, all);
    void all();
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
