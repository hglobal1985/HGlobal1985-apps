/**
 * 聊天的資料表（獨立資料庫 hg-chat）。訊息本身在聊天室裡（rooms.ts），不在這裡。
 * 對話和清單在合併帳號時不能只改編號（兩間對話要接起來），由這一區的 merged 自己做（merge.ts）。
 */
import { KEEP_GONE_NAME } from "../../shared.ts";
import { type MemberColumn, type TableRule, type Tables, move, stay } from "../../kernel/tables.ts";

const own = (what: string, members: Record<string, MemberColumn>, backup: TableRule["backup"] = true): TableRule => ({ what, db: "chat", members, backup });
const goes = move("delete");
const same = stay();
/** 刪除帳號也留著（只有編號）：他回來時，對話、好友、分類才接得回來；沒有回來的，清單上不會列。 */
const kept = move("stay");
export const tables: Tables = {
  chat_people: own("打開過聊天的人（名字、頭像的抄本，名冊問不到時才用）", { sub: { ...kept, wipe: KEEP_GONE_NAME ? ["avatar"] : ["avatar", "name"] } }),
  chat_friends: own("好友", { sub: kept, friend_sub: kept }),
  chat_tags: own("自己把人加進的分類", { sub: kept, other_sub: kept }),
  chat_secretaries: own("可以代表寰宇總部回訊息的人", { sub: goes }),
  chat_convs: own("兩個人的對話", { a_sub: same, b_sub: same }),
  // 刪除帳號：兩邊的都留著，對話封存起來只能看（那也是別人的紀錄）；他回來就接得上。合併由 merge.ts 處理。
  chat_members: own("每個人的聊天清單", { sub: same, peer_sub: same }),
  chat_joins: own("合併帳號後，聊天室裡面還沒跟著改的", { from_sub: same, to_sub: same }),
  chat_backups: { what: "每一間聊天室備份到哪裡", db: "chat", backup: true },
  chat_broadcasts: own("群發", { by_sub: move("stay"), sender: move("stay") }),
  chat_bc_to: own("群發給誰、誰看過", { sub: goes }),
  chat_shares: own("一次分享給很多位、還沒送完的", { by_sub: goes }, { skip: "送完就刪" }),
  chat_link_og: { what: "連結預覽的快取", db: "chat", backup: { skip: "快取，會自己重抓" } },
  chat_line_log: { what: "和官方 LINE 互傳的文字紀錄", db: "chat", backup: true },
  chat_line_read: own("官方 LINE 看到哪裡", { sub: goes }),
};
