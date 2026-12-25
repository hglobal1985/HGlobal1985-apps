/**
 * 聊天的資料表（獨立資料庫 learn-chat，沿用舊的，不搬）。新增資料表時，建表檔和這裡要一起改。
 * 對話是兩個人一間，合併帳號時不能只改編號（兩間對話要接起來），由 chat 這一區的 merged 自己做。
 */
import { type TableRule, type Tables, stay } from "../../kernel/tables.ts";

const own = (what: string, cols: string[], backup: TableRule["backup"] = true): TableRule => ({ what, db: "chat", members: Object.fromEntries(cols.map((c) => [c, stay()])), backup });
export const tables: Tables = {
  chat_people: own("聊天用的名片抄本", ["sub"]),
  chat_friends: own("好友", ["sub", "friend_sub"]),
  chat_links: own("上手下線的關係", ["sub", "other_sub"]),
  chat_convs: own("兩個人的對話", ["a_sub", "b_sub"]),
  chat_members: own("每個人的聊天清單", ["sub", "peer_sub"]),
  chat_msgs: own("訊息", ["by_sub"]),
  chat_settings: { what: "聊天設定", db: "chat", backup: true },
  chat_link_og: { what: "連結預覽的快取", db: "chat", backup: { skip: "快取，會自己重抓" } },
  chat_broadcasts: own("群發", ["by_sub"]),
  chat_bc_to: own("群發給誰", ["sub"]),
  chat_line_log: { what: "和官方 LINE 互傳的文字紀錄", db: "chat", backup: true },
  chat_line_read: own("官方 LINE 看到哪裡", ["sub"]),
  chat_tags: own("自己給朋友貼的標籤", ["sub", "other_sub"]),
};
