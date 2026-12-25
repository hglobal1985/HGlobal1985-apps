/** 會員的信箱：只給寄信用。看過誰的信箱要留紀錄（只記是誰，不記信箱是什麼）。 */
import type { Ctx } from "../env.ts";
import { batch, inChunks, marks, rows, st } from "../lib/db.ts";

/**
 * 這幾位的信箱：自己填的聯絡信箱優先，沒有才用登入帶來的（要對方驗證過；Apple 的代轉信箱排最後）。
 * 停用、刪除的人不給；沒有的就不列。
 */
export async function mailsOf(c: Ctx, app: string, members: string[], why: string): Promise<Record<string, string>> {
  const ids = [...new Set(members)].slice(0, 200);
  const [ok, own, login] = await Promise.all([
    inChunks(ids, 90, (x) => rows<{ id: string }>(c.roster, `SELECT id FROM persons WHERE id IN (${marks(x.length)}) AND state = 'ok' AND registered = 1`, ...x)),
    inChunks(ids, 90, (x) => rows<{ member_id: string; email: string }>(c.vault, `SELECT member_id, value AS email FROM private_values WHERE key = 'contact_email' AND member_id IN (${marks(x.length)})`, ...x)),
    inChunks(ids, 90, (x) => rows<{ member_id: string; email: string }>(c.vault, `SELECT member_id, email FROM identities WHERE member_id IN (${marks(x.length)}) AND email IS NOT NULL AND email_ok = 1 ORDER BY email_relay, last_at DESC, linked_at DESC`, ...x)),
  ]);
  const can = new Set(ok.map((x) => x.id));
  const emails: Record<string, string> = {};
  for (const x of [...own, ...login]) if (can.has(x.member_id)) emails[x.member_id] ??= x.email;
  const found = Object.keys(emails);
  if (found.length) c.after(batch(c.vault, [st("INSERT INTO access_log (member_id, app, what, why, at) SELECT value, ?, 'email', ?, ? FROM json_each(?)", app, why, c.at, JSON.stringify(found))]));
  return emails;
}
/** 這幾位登入用的 LINE 編號：官方帳號傳來的東西才知道是誰的。停用、刪除的不列。 */
export async function linesOf(c: Ctx, app: string, members: string[]): Promise<Record<string, string[]>> {
  const ids = [...new Set(members)].slice(0, 90);
  const [ok, login] = await Promise.all([
    rows<{ id: string }>(c.roster, `SELECT id FROM persons WHERE id IN (${marks(ids.length)}) AND state = 'ok' AND registered = 1`, ...ids),
    rows<{ member_id: string; subject: string }>(c.vault, `SELECT member_id, subject FROM identities WHERE member_id IN (${marks(ids.length)}) AND provider = 'line' ORDER BY linked_at`, ...ids),
  ]);
  const can = new Set(ok.map((x) => x.id));
  const out: Record<string, string[]> = {};
  for (const x of login) if (can.has(x.member_id)) (out[x.member_id] ??= []).push(x.subject);
  const found = Object.keys(out);
  if (found.length) c.after(batch(c.vault, [st("INSERT INTO access_log (member_id, app, what, why, at) SELECT value, ?, 'line', '綁定官方 LINE', ? FROM json_each(?)", app, c.at, JSON.stringify(found))]));
  return out;
}
