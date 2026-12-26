/** 個人頁的「Line 儲存櫃」按鈕：這個人看得到他幾個檔案。 */
import { CHAT_FOLDER } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { type Lock, eyesOf } from "./see.ts";

/** 同一種權限的一起算，不用把檔案一個一個讀出來。聊天裡傳的檔案不算（只有自己看得到）。 */
export async function seenCount(c: Ctx, owner: string): Promise<{ n: number; why?: string }> {
  const all = await rows<Lock & { chat: number; n: number }>(
    c.db,
    "SELECT owner_id, level, rule_json, folder_id LIKE ? AS chat, COUNT(*) AS n FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL GROUP BY level, rule_json, chat",
    `${CHAT_FOLDER}%`, owner,
  );
  const mine = c.viewer?.id === owner && !c.viewing;
  const list = all.filter((x) => mine || !x.chat || x.level !== "platinum");
  if (!list.length) return { n: 0, why: mine ? "你還沒有放檔案" : "他還沒有放檔案" };
  const eyes = await eyesOf(c, list);
  const n = list.reduce((sum, x) => sum + (eyes.can(x) ? x.n : 0), 0);
  if (n) return { n };
  return { n, why: eyes.unsure ? "會員中心暫時沒有回答，等一下再試" : c.viewer ? "目前沒有開放給你看的檔案" : "登入後才知道有沒有開放給你看的檔案" };
}
