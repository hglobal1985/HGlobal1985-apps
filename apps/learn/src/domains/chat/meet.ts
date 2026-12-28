/**
 * 面對面掃碼（杜杜龍 2026-12-28）：掃一下，雙方互為好友，也互相訂閱對方的頻道。按了就生效，可以復原。
 * 替對方訂閱，要掃到他自己打開給人掃的那一張（他上傳的 Am-Card，或系統給的短碼）；只有會員編號的，只幫自己訂閱。
 * 夫妻共用同一張：回 couple 和兩位的名片，請他選（pick）。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { friendCodeOf } from "../../shared.ts";
import { track } from "../achieve/uses.ts";
import { cardOwners } from "../members/am-card.ts";
import { announceFollow } from "../notices/subs.ts";
import { followStmt } from "../social/follow.ts";
import { befriend, type FriendState, whoIs } from "./people.ts";
import { tell } from "./reach.ts";

type Was = { id: string; /** 這一次才成為好友。 */ friend: boolean; /** 這一次才訂閱的人：[誰, 訂閱誰]。 */ subs: [string, string][] };
export type Met = FriendState & { /** 對方也訂閱我了。 */ both: boolean; undo: UndoInfo | null };

export async function meet(c: Ctx): Promise<Met> {
  const me = c.self;
  const body = await c.body<{ code?: unknown; pick?: unknown }>();
  const code = String(body.code ?? "");
  const id = await whoIs(c, code, String(body.pick ?? ""));
  const shown = "short" in (friendCodeOf(code) ?? {}) || (await cardOwners(c, code)).includes(id);
  const [state, fresh] = await befriend(c, id);
  const pairs: [string, string][] = shown ? [[me.id, id], [id, me.id]] : [[me.id, id]];
  const did = await write(c.db, pairs.map(([who, whom]) => followStmt(c, who, "channel", whom, true)));
  const subs = pairs.filter((_, i) => did[i]);
  if (subs.some(([who]) => who === me.id)) {
    c.after(announceFollow(c, "channel", id), "通知訂閱");
    track(c, "subscribe");
  }
  if (!fresh && !subs.length) return { ...state, both: shown, undo: null };
  const { stmt, undo } = undoable(c, "chat.meet", `已經和${state.peer.name}${shown ? "互加好友、互相訂閱" : "成為好友，也訂閱了他"}`, { id, friend: fresh, subs } satisfies Was);
  await write(c.db, [stmt]);
  return { ...state, both: shown, undo };
}
/** 只收回這一次加上去的；本來就是好友、本來就訂閱的不動。 */
export async function undoMeet(c: Ctx, was: Was): Promise<void> {
  if (was.subs.length) await write(c.db, was.subs.map(([who, whom]) => followStmt(c, who, "channel", whom, false)));
  if (!was.friend) return;
  await write(c.chat, [st(c.chat, "DELETE FROM chat_friends WHERE (sub = ?1 AND friend_sub = ?2) OR (sub = ?2 AND friend_sub = ?1)", c.me.id, was.id)]);
  c.after(Promise.all([tell(c, c.me.id), tell(c, was.id)]), "聊天清單");
}
