/**
 * 誰看得到逐字稿（杜杜龍 2026-12-28）：只有超級管理員，和他指定來幫忙改稿的人；雲端檔案的主人看得到自己的。
 * 字幕、AI 重點、問 AI、搜尋「影片裡講過」不受影響。這裡只管「看不看得到字」，那一筆教材、檔案打不打得開照舊由 gate、see 決定。
 */
import { type SpeechReader, isSuper } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";

type Row = { member_id: string; by_id: string; created_at: string };
const one = (c: Ctx, id: string): Promise<Row | null> => row<Row>(c.db, "SELECT member_id, by_id, created_at FROM transcript_readers WHERE member_id = ?", id);
const add = (c: Ctx, r: Row): Stmt => st(c.db, "INSERT OR IGNORE INTO transcript_readers (member_id, by_id, created_at) VALUES (?, ?, ?)", r.member_id, r.by_id, r.created_at);
const drop = (c: Ctx, id: string): Stmt => st(c.db, "DELETE FROM transcript_readers WHERE member_id = ?", id);

/** 他看不看得到逐字稿。owner＝這是誰的檔案（教材不用給）。 */
export async function mayRead(c: Ctx, owner = ""): Promise<boolean> {
  const me = c.viewer;
  if (!me) return false;
  return isSuper(me) || me.id === owner || !!(await one(c, me.id));
}
export const mustRead = async (c: Ctx, owner = ""): Promise<void> => {
  if (!(await mayRead(c, owner))) fail(403, "forbidden", "逐字稿只給幫忙改稿的人看");
};

export async function readerList(c: Ctx): Promise<{ items: SpeechReader[] }> {
  const list = await rows<Row>(c.db, "SELECT member_id, by_id, created_at FROM transcript_readers ORDER BY created_at DESC LIMIT 500");
  const cards = await c.roster.cards(list.map((r) => r.member_id));
  return { items: list.map(({ member_id: id }) => ({ id, name: cards.get(id)?.name ?? "已經不在名冊", avatar: cards.get(id)?.avatar ?? null, sub: [cards.get(id)?.rankName, cards.get(id)?.center?.name].filter(Boolean).join("・") })) };
}
/** 挑人：打兩個字以上。 */
export async function readerFind(c: Ctx): Promise<{ items: SpeechReader[] }> {
  const text = (c.q("q") ?? "").trim();
  if ([...text].length < 2) return { items: [] };
  const list = await c.roster.people({ text, limit: 20 });
  return { items: list.map((x) => ({ id: x.id, name: x.name, avatar: x.avatar, sub: [x.rankName, x.center?.name].filter(Boolean).join("・") })) };
}
/** 加進來、拿掉：按了就生效，五秒內可以復原。 */
export async function setReader(c: Ctx, on: boolean): Promise<{ undo: UndoInfo }> {
  const id = c.params["member"]!;
  const [who, was] = await Promise.all([c.roster.card(id), one(c, id)]);
  if (on ? !who : !was) return notFound("這位會員");
  const name = who?.name ?? "這位會員";
  const { stmt, undo } = undoable(c, "speech.reader", on ? `${name}看得到逐字稿了` : `${name}不再看得到逐字稿`, { id, was });
  await write(c.db, [on ? add(c, { member_id: id, by_id: c.me.id, created_at: c.now }) : drop(c, id), stmt, audit(c, on ? "speech.reader.add" : "speech.reader.remove", "member", id, name)]);
  return { undo };
}
export async function undoReader(c: Ctx, d: { id: string; was: Row | null }): Promise<void> {
  await write(c.db, [d.was ? add(c, d.was) : drop(c, d.id)]);
}
