/** 切頭尾：按下去以後做什麼。 */
import { api, refresh } from "@kit/data";
import { flashFail, undoBar, type UndoInfo } from "@kit/ui";
import type { TrimRow, TrimWhy } from "@shared/trims.ts";
import type { Cut } from "./cut.ts";

export const TRIMS = "/admin/trims";
const again = () => refresh(TRIMS, "/admin/today");
async function send(path: string, body: object): Promise<boolean> {
  try {
    const { undo } = await api<{ undo: UndoInfo }>("POST", path, body);
    void again();
    undoBar(undo, again);
    return true;
  } catch (e) {
    flashFail(e);
    void again();
    return false;
  }
}
/** 發布；頭尾都不切＝整支都播。 */
export const save = (r: TrimRow, x: Cut, why: TrimWhy | null = null): Promise<boolean> => (x.from <= 0 && x.to >= r.long ? keep(r) : send(`${TRIMS}/${r.id}`, { ...x, why }));
export const keep = (r: TrimRow): Promise<boolean> => send(`${TRIMS}/${r.id}/keep`, {});
