/**
 * 綁定：官方帳號回一個連結，登入行動大學打開就綁好了；用 LINE 登入的會員自動綁好。
 * 寰宇系統創辦人的 LINE 綁定只有兩個人能解除：他自己、杜杜龍（超級管理員）。別人不能改走，也不會自動換（杜杜龍 2026-12-27）。
 * 要換 LINE 帳號：先解除，再用新的 LINE 打開綁定連結。
 */
import { type LineBindView, type LineMine, isSuper, iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { row, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { audit } from "../../kernel/audit.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { addFriendUrl, profileOf } from "./api.ts";
import { forgetLineIds, lineIdsOf } from "./binds.ts";
import { hideBoundMenu, showBoundMenu } from "./menu.ts";

const LETTERS = "abcdefghjkmnpqrstuvwxyz23456789";
export const bindUrl = (origin: string, code: string): string => `${origin}/line/bind?c=${code}&openExternalBrowser=1`;
/** 這個 LINE 的綁定代碼（一個 LINE 固定一個）。told＝這就回給他了，接下來十秒不用再說一次。 */
export async function codeFor(b: Base, line: string, told = false): Promise<string> {
  const had = await row<{ code: string }>(b.db, "SELECT code FROM line_codes WHERE line_id = ? ORDER BY created_at DESC LIMIT 1", line);
  const code = had?.code ?? [...crypto.getRandomValues(new Uint8Array(12))].map((n) => LETTERS[n % LETTERS.length]).join("");
  if (!had) {
    await run(b.db, "INSERT INTO line_codes (code, line_id, created_at) VALUES (?, ?, ?)", code, line, b.now);
    // LINE 上的名字給綁定頁確認用；回覆不等它。
    b.after(profileOf(b.env, line).then((p) => (p.name ? run(b.db, "UPDATE line_codes SET name = ? WHERE code = ?", p.name, code) : undefined)), "LINE 名字");
  }
  if (told) await run(b.db, "UPDATE line_codes SET replied_at = ? WHERE code = ?", b.now, code);
  return code;
}
type Code = { line_id: string; name: string };
const codeRow = (b: Base, code: unknown): Promise<Code | null> => (typeof code === "string" && /^[a-z0-9]{8,40}$/.test(code) ? row<Code>(b.db, "SELECT line_id, name FROM line_codes WHERE code = ?", code) : Promise.resolve(null));
const bound = async (b: Base, line: string): Promise<string | null> => (await row<{ m: string }>(b.db, "SELECT member_id AS m FROM line_binds WHERE line_id = ?", line))?.m ?? null;
/** 綁在別人身上：那一位是不是創辦人（會員中心沒回答就先不動，丟出錯誤）。 */
async function lockedTo(b: Base, member: string): Promise<boolean> {
  const card = await b.roster.card(member);
  return card ? card.founder : fail(503, "identity_busy", "現在查不到這個 LINE 綁在誰身上，請 3 分鐘後再試");
}

/** 打開綁定連結看到的。 */
export async function bindView(c: Ctx): Promise<LineBindView> {
  const x = await codeRow(c, c.q("c"));
  if (!x) return { state: "used", name: "" };
  const owner = await bound(c, x.line_id);
  const state = !owner || !c.viewer ? "ok" : owner === c.viewer.id ? "mine" : (await lockedTo(c, owner)) ? "locked" : "other";
  return { state, name: x.name };
}
/** 綁定（confirm＝這個 LINE 本來綁在別的會員身上，他說要改綁過來）。 */
export async function bind(c: Ctx): Promise<LineBindView> {
  const me = c.me.id;
  const { code, confirm } = await c.body<{ code?: unknown; confirm?: unknown }>();
  const x = (await codeRow(c, code)) ?? fail(404, "bind_used", "這個綁定連結已經失效，請回到 LINE 再傳一次訊息取得新的連結");
  const owner = await bound(c, x.line_id);
  if (owner === me) return { state: "mine", name: x.name };
  if (owner) {
    if (await lockedTo(c, owner)) return fail(403, "bind_locked", "這個 LINE 帳號已經綁定寰宇系統創辦人，不能改綁到其他會員。");
    if (confirm !== true) return fail(409, "bound_other", "這個 LINE 帳號已經綁定別的會員，要改綁到你這裡嗎？");
  }
  if (!(await join(c, me, x.line_id, owner))) return fail(409, "changed", "剛剛有人改過這個綁定，請重新打開連結");
  await write(c.db, [audit(c, "line.bind", "member", me, owner ? `原本綁在 ${owner}` : "")]);
  return { state: "mine", name: x.name };
}
/** 綁上去；was＝現在綁在誰身上（和看到的不一樣就不動）。綁好以後：先保留的補存、下方選單換成「容量統計」。 */
async function join(b: Base, member: string, line: string, was: string | null): Promise<boolean> {
  const [done] = await write(b.db, [
    st(
      b.db,
      `INSERT INTO line_binds (line_id, member_id, created_at) SELECT ?1, ?2, ?3 WHERE COALESCE((SELECT member_id FROM line_binds WHERE line_id = ?1), '') = ?4
       ON CONFLICT(line_id) DO UPDATE SET member_id = ?2, menu_id = '', created_at = ?3`,
      line, member, b.now, was ?? "",
    ),
    st(b.db, "DELETE FROM line_left WHERE member_id = ? AND line_id = ?", member, line),
    st(b.db, "UPDATE line_inbox SET state = 'wait', tries = 0, updated_at = ? WHERE line_id = ? AND state IN ('wait', 'hold') AND EXISTS (SELECT 1 FROM line_binds WHERE line_id = ? AND member_id = ?)", iso(), line, line, member),
  ]);
  if (!done) return false;
  for (const m of [member, was]) if (m) forgetLineIds(b, m);
  await enqueue(b, { kind: "line.catchup", key: `line.catchup:${line}`, payload: { line } });
  b.after(showBoundMenu(b, line), "LINE 選單");
  return true;
}

/** 解除這位會員全部的 LINE；已經存的檔案不受影響，之後也不會自動綁回去。回解除了幾個，按錯了可以復原。 */
export async function unbind(c: Ctx, member: string): Promise<{ count: number; undo?: UndoInfo }> {
  if (member !== c.self.id && !isSuper(c.self) && (await lockedTo(c, member))) return fail(403, "bind_locked", "寰宇系統創辦人的 LINE 綁定，只有他自己和超級管理員可以解除。");
  const lines = (await rows<{ id: string }>(c.db, "SELECT line_id AS id FROM line_binds WHERE member_id = ?", member)).map((x) => x.id);
  if (!lines.length) return { count: 0 };
  const back = undoable(c, "line.unbind", "已解除綁定", { member, lines });
  await write(c.db, [
    back.stmt,
    st(c.db, "INSERT OR REPLACE INTO line_left (member_id, line_id, by_id, at) SELECT member_id, line_id, ?2, ?3 FROM line_binds WHERE member_id = ?1", member, c.me.id, c.now),
    st(c.db, "DELETE FROM line_binds WHERE member_id = ?", member),
    audit(c, "line.unbind", "member", member, `${lines.length} 個`),
  ]);
  forgetLineIds(c, member);
  c.after(Promise.all(lines.map((l) => hideBoundMenu(c, l))), "LINE 選單");
  return { count: lines.length, undo: back.undo };
}
/** 復原：綁回去；這段時間已經改綁給別人的不動。 */
export async function undoUnbind(c: Ctx, d: { member: string; lines: string[] }): Promise<void> {
  for (const line of d.lines) await join(c, d.member, line, null);
}

/** 我的 LINE：綁了沒、加好友的網址、解除過的還是不是好友（重新綁定時從第二步開始）。 */
export async function mine(c: Ctx): Promise<LineMine> {
  const [ids, left] = await Promise.all([
    lineIdsOf(c, c.me.id),
    row(c.db, "SELECT 1 AS x FROM line_left l JOIN line_friends f ON f.line_id = l.line_id AND f.friend = 1 WHERE l.member_id = ? LIMIT 1", c.me.id),
  ]);
  // 封鎖、刪掉好友時 LINE 會通知；沒有紀錄的當作還是好友，不要亂提醒。
  const gone = ids.length ? await row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM line_friends WHERE friend = 0 AND line_id IN (SELECT value FROM json_each(?))", JSON.stringify(ids)) : null;
  return { bound: ids.length > 0, add: addFriendUrl(c.env), friend: !!left, lost: ids.length > 0 && gone?.n === ids.length, locked: c.me.founder };
}

/**
 * 用 LINE 登入的會員，會員中心知道他的 LINE 編號：直接綁好，不用再傳訊息、按連結。
 * 只新增不更改：這個 LINE 已經綁給任何人、他自己解除過的都不動；創辦人永遠略過。
 */
export async function autoBind(c: Ctx): Promise<{ bound: boolean }> {
  const me = c.me;
  if (me.founder || me.unsure || c.viewing) return { bound: false };
  const { ids } = await c.id.call<{ ids: Record<string, string[]> }>("line/find", { members: [me.id] });
  let some = false;
  for (const line of (ids[me.id] ?? []).filter((x) => /^U[0-9a-f]{32}$/.test(x))) {
    const [owner, left] = await Promise.all([bound(c, line), row(c.db, "SELECT 1 AS x FROM line_left WHERE member_id = ? AND line_id = ?", me.id, line)]);
    if (!owner && !left && (await join(c, me.id, line, null))) some = true;
  }
  return { bound: some };
}
