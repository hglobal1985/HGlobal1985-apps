/**
 * 會員帳號合併時的聊天搬家（杜杜龍 2026-12-20：「合併成同一個對話，把不同帳號跟同一個人聊天的內容依照時間合併在一起」）。
 * 在 member-merge.ts 的通用搬家「之前」做，因為對話表要維持「a_sub < b_sub、同兩個人只有一個對話」：
 * - 被併掉帳號（dropped）和某人有對話、保留帳號（kept）和同一人也有：dropped 那個房間的訊息併進 kept 的房間，
 *   依時間重新排序（core/chat-room-core.ts 的 absorb），清單列重算未讀與最後一則，dropped 的對話從清單拿掉（舊房間原封不動保留，訊息永久不刪）。
 * - 只有 dropped 有的對話：整個對話改成 kept（對話表重新排 a/b、房間裡的傳送者與已讀位置也換）。
 * - kept 和 dropped 彼此之間的對話：合併後變成「自己和自己」，從兩邊清單拿掉（房間保留）。
 * 可重複執行：做過的對話已經不在 dropped 名下，不會再做一次；房間也記住併過哪個來源。
 */
import { chatPreview, type ChatMsgKind } from "../contract/chat.ts";
import type { D1Database } from "../d1.ts";
import type { RoomMsgRow } from "./chat-room-core.ts";
import type { ChatRooms } from "./chat-rooms.ts";

type Conv = { id: number; a_sub: string; b_sub: string };
type Absorbed = { last: number; lastMsg: RoomMsgRow | null; reads: Record<string, number>; unread: Record<string, number> };

const recalled = (m: RoomMsgRow) => !!m.meta && m.meta.includes('"recalled"');

async function ensureInit(rooms: ChatRooms, c: Conv) {
  await rooms.room(c.id, "init", { a: c.a_sub, b: c.b_sub });
}

/** 搬聊天；回傳處理了幾個對話。 */
export async function mergeChats(db: D1Database, rooms: ChatRooms, kept: string, dropped: string): Promise<number> {
  const { results: mine } = await db.prepare("SELECT id, a_sub, b_sub FROM chat_convs WHERE a_sub = ?1 OR b_sub = ?1").bind(dropped).all<Conv>();
  let n = 0;
  const touched = new Set<string>([kept, dropped]);
  for (const c of mine) {
    const peer = c.a_sub === dropped ? c.b_sub : c.a_sub;
    touched.add(peer);
    if (peer === kept) {
      // 自己的兩個帳號彼此聊過：合併後沒有意義，從清單拿掉（房間保留）
      await db.batch([db.prepare("DELETE FROM chat_members WHERE conv_id = ?").bind(c.id), db.prepare("DELETE FROM chat_convs WHERE id = ?").bind(c.id)]);
      n++;
      continue;
    }
    const [a, b] = kept < peer ? [kept, peer] : [peer, kept];
    const target = await db.prepare("SELECT id, a_sub, b_sub FROM chat_convs WHERE a_sub = ? AND b_sub = ?").bind(a, b).first<Conv>();
    await ensureInit(rooms, c);
    if (!target) {
      // 只有被併掉的帳號和這個人聊過：整個對話直接改到保留帳號名下
      await rooms.room(c.id, "rename", { from: dropped, to: kept });
      await db.batch([
        db.prepare("UPDATE chat_convs SET a_sub = ?, b_sub = ? WHERE id = ?").bind(a, b, c.id),
        db.prepare("UPDATE OR IGNORE chat_members SET sub = ?1 WHERE conv_id = ?2 AND sub = ?3").bind(kept, c.id, dropped),
        db.prepare("UPDATE chat_members SET peer_sub = ?1 WHERE conv_id = ?2 AND peer_sub = ?3").bind(kept, c.id, dropped),
      ]);
      n++;
      continue;
    }
    // 兩個帳號都和這個人聊過：併成同一個對話，依時間排
    await ensureInit(rooms, target);
    const msgs: RoomMsgRow[] = [];
    let reads: Record<string, number> = {};
    for (let after = 0, page = 0; page < 100; page++) {
      const d = await rooms.room<{ msgs: RoomMsgRow[]; more: boolean; reads: Record<string, number> }>(c.id, "dump", { after });
      msgs.push(...d.msgs);
      reads = d.reads;
      if (!d.more || !d.msgs.length) break;
      after = d.msgs[d.msgs.length - 1]!.seq;
    }
    const r = await rooms.room<Absorbed>(target.id, "absorb", { src: `c${c.id}`, from: dropped, to: kept, msgs, reads });
    const pins = await db.prepare("SELECT sub, pinned_at FROM chat_members WHERE conv_id IN (?, ?) AND pinned_at IS NOT NULL").bind(c.id, target.id).all<{ sub: string; pinned_at: string }>();
    const pinOf = (s: string) => pins.results.filter((p) => p.sub === s || (s === kept && p.sub === dropped)).map((p) => p.pinned_at).sort().pop() ?? null;
    const lm = r.lastMsg;
    const text = !lm ? "" : recalled(lm) ? "已收回訊息" : chatPreview(lm.kind as ChatMsgKind, lm.body);
    const row = (s: string, other: string) =>
      db
        .prepare("INSERT INTO chat_members (sub, conv_id, peer_sub, read_seq, unread, last_seq, last_at, last_text, last_mine, pinned_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT(sub, conv_id) DO UPDATE SET read_seq = excluded.read_seq, unread = excluded.unread, last_seq = excluded.last_seq, last_at = excluded.last_at, last_text = excluded.last_text, last_mine = excluded.last_mine, pinned_at = excluded.pinned_at")
        .bind(s, target.id, other, r.reads[s] ?? 0, r.unread[s] ?? 0, r.last, lm?.at ?? "", text, lm?.by_sub === s ? 1 : 0, pinOf(s));
    await db.batch([
      row(kept, peer),
      row(peer, kept),
      db.prepare("UPDATE chat_convs SET last_seq = ? WHERE id = ?").bind(r.last, target.id),
      db.prepare("DELETE FROM chat_members WHERE conv_id = ?").bind(c.id),
      db.prepare("DELETE FROM chat_convs WHERE id = ?").bind(c.id),
    ]);
    n++;
  }
  if (n) await rooms.bump([...touched]).catch(() => undefined);
  return n;
}
