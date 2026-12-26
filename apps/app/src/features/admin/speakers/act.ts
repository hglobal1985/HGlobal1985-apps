/** 改完一位：重抓名單、個人頁、全站的頭像，下面給「復原」。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText, undoBar, type UndoInfo } from "@kit/ui";

export const PATH = "/admin/speakers";
export const fresh = () => refresh(PATH, "/people", "/faces", "/find/people");
/** 送出去；失敗就說原因、回 false。 */
export async function send(method: "PUT" | "POST", path: string, body: object): Promise<boolean> {
  try {
    const { undo, note } = await api<{ undo?: UndoInfo; note?: string }>(method, PATH + path, body);
    await fresh();
    if (undo) undoBar(undo, fresh);
    if (note) flashText(note, "bad");
    return true;
  } catch (e) {
    flashText(errorText(e), "bad");
    return false;
  }
}
