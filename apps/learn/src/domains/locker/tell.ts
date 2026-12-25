/** 頻道有新內容：通知訂閱的人（工作 locker.tell，存進來十分鐘後才做）。 */
import type { Base } from "../../kernel/base.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { notified } from "../../kernel/notify.ts";
import { followersOf } from "../social/follow.ts";

/**
 * 公開的寫檔名；只給團隊、白金以上看的不寫（訂閱的人不一定看得到）。私密、有連結、自訂、聊天檔案、還沒選權限的不通知。
 * 每個檔案只通知一次；同一位 12 小時內併成一則。
 */
export async function tell(b: Base, p: { owner: string }): Promise<void> {
  const list = await rows<{ id: string; name: string; level: string; by_id: string }>(
    b.db,
    "SELECT id, name, level, by_id FROM locker_files WHERE owner_id = ? AND told = 0 AND deleted_at IS NULL AND pending = 0 AND level IN ('public', 'team', 'platinum') AND substr(folder_id, 1, 5) <> 'chat-' ORDER BY created_at DESC LIMIT 500",
    p.owner,
  );
  if (!list.length) return;
  const [to, card] = await Promise.all([followersOf(b, "channel", p.owner), b.roster.card(p.owner)]);
  const open = list.filter((x) => x.level === "public");
  const body = open.length ? `新內容：${open[0]!.name}${list.length > 1 ? ` 等 ${list.length} 個` : ""}` : "有新內容，點進去看看（依你的權限顯示）";
  const link = open.length === 1 && list.length === 1 ? `/f/${open[0]!.id}` : `/channel/${card?.code ?? p.owner}`;
  const by = list.every((x) => x.by_id === list[0]!.by_id) ? list[0]!.by_id : "";
  const n = notified(b, { type: "channel_new", to: to.filter((x) => x !== p.owner && x !== by), title: `${card?.name ?? "你訂閱的頻道"} 的頻道有新內容`, body, link, group: `channel:${p.owner}`, hours: 12 });
  await write(b.db, [...n.list, st(b.db, "UPDATE locker_files SET told = 1 WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(list.map((x) => x.id)))]);
  await n.wake();
}
