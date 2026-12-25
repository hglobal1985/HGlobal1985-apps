import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";

/** 這位會員還沒讀的聊天訊息有幾則（清單那一列就記著，不用去數訊息）。 */
export const chatUnread = async (b: Base, member: string): Promise<number> => (await rows<{ n: number }>(b.chat, "SELECT COALESCE(SUM(unread), 0) AS n FROM chat_members WHERE sub = ? AND unread > 0", member))[0]?.n ?? 0;
