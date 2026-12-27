/**
 * 兩個帳號合併時，聊天要跟著做的事（刪除帳號照 tables.ts 登記的拿掉就好）。先在資料庫一次改好（清單馬上就對），
 * 聊天室裡面再一間一間改：還沒改到的記在 chat_joins，有人打開那一間時會先改好，每十分鐘也會接著做。
 */
import type { Base } from "../../kernel/base.ts";
import { rows, st, write } from "../../kernel/db.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { settle, tell } from "./reach.ts";

type Pair = { f: number; p: string; t: number | null };
const EACH = "SELECT value FROM json_each(?)";
export async function merged(b: Base, from: string, to: string): Promise<void> {
  // 上一次合併還沒改完的先做完，不然同一間要改兩次會亂掉。
  while ((await settle(b)) === 200);
  const list = await rows<Pair>(b.chat, "SELECT f.conv_id AS f, f.peer_sub AS p, (SELECT t.conv_id FROM chat_members t WHERE t.sub = ?2 AND t.peer_sub = f.peer_sub) AS t FROM chat_members f WHERE f.sub = ?1", from, to);
  // 三種：兩個帳號彼此的對話（拿掉）、對方和兩個帳號都聊過（接成一間）、只和被併掉的那個聊過（換人就好）。
  const self = list.filter((x) => x.p === to).map((x) => x.f);
  const join = list.filter((x) => x.p !== to && x.t);
  const swap = list.filter((x) => x.p !== to && !x.t).map((x) => x.f);
  const ids = (l: number[]) => JSON.stringify(l);
  const gone = ids([...self, ...join.map((x) => x.f)]);
  const people = JSON.stringify([from, to, ...list.map((x) => x.p)]);
  await write(b.chat, [
    st(b.chat, "INSERT OR REPLACE INTO chat_joins (conv_id, into_id, from_sub, to_sub, at) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ?2, ?3, ?4 FROM json_each(?1)", JSON.stringify([...join.map((x) => [x.f, x.t]), ...swap.map((x) => [x, null])]), from, to, b.now),
    // 釘選跟著留下的那一間。
    st(b.chat, `UPDATE chat_members SET pinned_at = COALESCE(pinned_at, (SELECT o.pinned_at FROM json_each(?1) j JOIN chat_members o ON o.conv_id = json_extract(j.value, '$[0]') AND o.sub = CASE WHEN chat_members.sub = ?3 THEN ?2 ELSE chat_members.sub END WHERE json_extract(j.value, '$[1]') = chat_members.conv_id))
      WHERE sub IN (SELECT value FROM json_each(?4)) AND conv_id IN (SELECT json_extract(value, '$[1]') FROM json_each(?1))`, JSON.stringify(join.map((x) => [x.f, x.t])), from, to, people),
    // 接起來的兩間只要有一間沒有隱藏，就照常列。
    st(b.chat, `UPDATE chat_members SET hidden_at = NULL WHERE hidden_at IS NOT NULL AND sub IN (SELECT value FROM json_each(?4)) AND EXISTS (SELECT 1 FROM json_each(?1) j JOIN chat_members o ON o.conv_id = json_extract(j.value, '$[0]') AND o.sub = CASE WHEN chat_members.sub = ?3 THEN ?2 ELSE chat_members.sub END
      WHERE json_extract(j.value, '$[1]') = chat_members.conv_id AND o.last_at <> '' AND o.hidden_at IS NULL)`, JSON.stringify(join.map((x) => [x.f, x.t])), from, to, people),
    st(b.chat, `DELETE FROM chat_members WHERE sub IN (${EACH}) AND conv_id IN (${EACH})`, people, gone),
    // 對話那一列不可以刪（編號會被重新用到，接到別人的房間）：改成誰都不是。
    st(b.chat, `UPDATE chat_convs SET a_sub = '@gone:' || id, b_sub = '@gone' WHERE id IN (${EACH})`, gone),
    st(b.chat, `UPDATE chat_convs SET a_sub = MIN(?1, CASE WHEN a_sub = ?2 THEN b_sub ELSE a_sub END), b_sub = MAX(?1, CASE WHEN a_sub = ?2 THEN b_sub ELSE a_sub END) WHERE id IN (SELECT value FROM json_each(?3)) AND ?2 IN (a_sub, b_sub)`, to, from, ids(swap)),
    st(b.chat, `UPDATE chat_members SET sub = ?1 WHERE sub = ?2 AND conv_id IN (SELECT value FROM json_each(?3))`, to, from, ids(swap)),
    st(b.chat, `UPDATE chat_members SET peer_sub = ?1 WHERE sub IN (SELECT value FROM json_each(?4)) AND peer_sub = ?2 AND conv_id IN (SELECT value FROM json_each(?3))`, to, from, ids(swap), people),
    // 兩個帳號本來是好友：不要變成自己加自己。
    st(b.chat, "DELETE FROM chat_friends WHERE sub = ?1 AND friend_sub = ?1", to),
    st(b.chat, "DELETE FROM chat_tags WHERE sub = ?1 AND other_sub = ?1", to),
  ]);
  await enqueue(b, { kind: "chat.join", key: "chat.join" });
  b.after(Promise.all([...new Set([to, ...list.map((x) => x.p)])].map((who) => tell(b, who))), "聊天清單");
}
