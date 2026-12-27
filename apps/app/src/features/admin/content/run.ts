/** 「全部內容」：網址、把勾起來的一次改好（伺服器一次做一批，沒輪到的接著送）。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar } from "@kit/ui";
import type { LibDo, LibDone } from "@shared/library.ts";
import { stale } from "@/features/studio/publish.ts";

export const CONTENT = "/admin/content";
/** 會員看到的那幾頁也都過期了；「還沒歸到系列的課」是待辦，也要重算（復原也走這裡）。 */
const fresh = async (): Promise<void> => {
  stale();
  await refresh(CONTENT, "/admin/audience", "/admin/terms", "/todos", "/admin/today");
};
/** 正在改：做到第幾個、全部幾個。 */
export type Work = { done: number; all: number };

/** 照順序做完每一件事；回沒改到的（和原因）。中途出錯就停，已經改好的照樣可以復原。 */
export async function change(ids: readonly string[], steps: readonly LibDo[], say: string, tick: (w: Work) => void): Promise<{ ok: boolean; skip: LibDone["skip"] }> {
  const undo: LibDone["undo"] = [];
  const skip: LibDone["skip"] = [];
  const all = ids.length * steps.length;
  let done = 0;
  let ok = true;
  try {
    for (const [i, step] of steps.entries()) {
      for (let rest: readonly string[] = ids; rest.length; ) {
        tick({ done: (i + 1) * ids.length - rest.length, all });
        const r = await api<LibDone>("POST", CONTENT, { ...step, ids: rest });
        undo.unshift(...r.undo);
        skip.push(...r.skip);
        done += r.done;
        if (r.rest.length >= rest.length) break;
        rest = r.rest;
      }
    }
  } catch (e) {
    ok = false;
    flashText(errorText(e), "bad");
  }
  await fresh();
  if (undo.length)
    undoBar(`${say}（${done} 個）`, async () => {
      for (const u of undo) await api("POST", `/undo/${u.id}`);
      await fresh();
    });
  else if (ok && !skip.length) flashText("本來就是這樣，沒有要改的", "plain");
  return { ok, skip };
}
