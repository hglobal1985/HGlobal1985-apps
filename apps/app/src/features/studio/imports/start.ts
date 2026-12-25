/** 發布成功後，把「以後自動檢查」交代給伺服器；復原時一起拿掉。 */
import { api, errorText, refresh } from "@kit/data";
import { flashText } from "@kit/ui";
import type { SyncDone } from "@shared/imports.ts";
import type { StudioDoc } from "@shared/studio.ts";
import type { After } from "./pour.ts";

/** 回剛設好的編號。加進去的教材已經全部又拿掉的，不用設。 */
export async function startSyncs(course: string, list: readonly After[], doc: StudioDoc): Promise<string[]> {
  const ids: string[] = [];
  for (const { lessons, ...x } of list) {
    if (lessons.length && !lessons.some((id) => doc.lessons[id])) continue;
    try {
      ids.push((await api<SyncDone>("POST", "/imports/syncs", { ...x, course })).item.id);
    } catch (e) {
      flashText(`「${x.label}」的自動檢查沒有設好：${errorText(e)}`, "bad");
    }
  }
  if (ids.length) refresh("/imports");
  return ids;
}
export async function stopSyncs(ids: Promise<string[]>): Promise<void> {
  for (const id of await ids) await api("DELETE", `/imports/syncs/${id}`).catch(() => undefined);
  refresh("/imports");
}
