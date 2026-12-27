/**
 * 刪除過帳號的人再回來：用同一個 LINE／Google／Apple 登入，就沿用原本的會員編號，以前的對話才接得回來（杜杜龍 2026-12-27）。
 * 刪除時只留「登入記號」：用伺服器的機密算出來的一段字，看不出是誰、也算不回去。只認記號，不用名字、信箱、電話對人。
 * 機密借用通知簽章的總鑰匙（本來就有，不用多設一把），再加一段用途的字，和簽章用的不會一樣。
 * 沒有這把鑰匙、或哪一天換了鑰匙：舊的記號對不上，回來的人就當新會員，不會認錯人。
 */
import type { Ctx } from "../env.ts";
import { base64url, hmac, utf8 } from "../lib/crypto.ts";
import { row, rows, type Stmt, st } from "../lib/db.ts";
import type { Identity } from "./providers.ts";

type Who = Pick<Identity, "provider" | "sub">;

async function markOf(c: Ctx, i: Who): Promise<string | null> {
  const master = c.env.WEBHOOK_SIGNING_KEY;
  return master ? base64url(await hmac((await hmac(utf8(master), "login-mark:1")) as Uint8Array<ArrayBuffer>, `${i.provider}:${i.sub}`)) : null;
}

/** 刪除帳號時：把這幾個編號（本人和併進來的）的每一種登入方式留下記號，都算在本人身上。again＝還原備份以後照著再刪一次，停用中和日期照原本記的。 */
export async function markWork(c: Ctx, member: string, all: readonly string[], how: { off: boolean; again: boolean }): Promise<Stmt[]> {
  const list = await rows<{ provider: Who["provider"]; sub: string }>(c.vault, "SELECT provider, subject AS sub FROM identities WHERE member_id IN (SELECT value FROM json_each(?))", JSON.stringify(all));
  const marks = (await Promise.all(list.map((i) => markOf(c, i)))).filter((x) => x !== null);
  const now = how.again ? "" : ", at = excluded.at, off = excluded.off";
  return marks.map((m) => st(`INSERT INTO login_marks (mark, member_id, at, off) VALUES (?, ?, ?, ?) ON CONFLICT (mark) DO UPDATE SET member_id = excluded.member_id, used_at = NULL${now}`, m, member, c.at, how.off ? 1 : 0));
}

/** gone＝空殼還在，等他回來；here＝他已經用別種登入方式回來了，這一種接上去就好。off＝刪除時正在停用中。 */
export type Back = { mark: string; member: string; how: "gone" | "here"; off: boolean };
/** 這個登入方式是不是刪除過的人留下的。沒有記號、或那個編號已經不在了，就是 null（照新會員處理）。 */
export async function backOf(c: Ctx, i: Who): Promise<Back | null> {
  const mark = await markOf(c, i);
  const m = mark ? await row<{ member_id: string; off: number }>(c.vault, "SELECT member_id, off FROM login_marks WHERE mark = ? AND used_at IS NULL", mark) : null;
  if (!m) return null;
  // 回來以後又和別的帳號合併：認留下來的那一個
  const p = await row<{ id: string; state: string }>(c.roster, "SELECT id, state FROM persons WHERE id = (SELECT COALESCE(merged_into, id) FROM persons WHERE id = ?)", m.member_id);
  return p ? { mark: mark!, member: p.id, how: p.state === "gone" ? "gone" : "here", off: m.off === 1 } : null;
}
export const usedMark = (c: Ctx, mark: string): Stmt => st("UPDATE login_marks SET used_at = ? WHERE mark = ?", c.at, mark);
