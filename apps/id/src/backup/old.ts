/**
 * 舊會員中心留下來的兩樣東西：
 * 一、舊資料庫（綁定叫 OLD_ID）整份留著、只能看（杜杜龍 2026-12-25 決定）。只有一種情況會動到它：會員刪除帳號，
 *   他在裡面的資料也一起清掉。時間和舊備份一樣，刪掉滿三個星期才做（那之前誤刪的還救得回來）。
 *   沒有綁舊資料庫的地方（本機、演練）什麼都不做；晚一點才綁上去也沒關係，之前漏的會補做。
 * 二、舊的每週備份（檔案桶 backups/<日期>/）：不會再有新的，滿 35 天就清掉，刪除帳號的人才不會一直留在裡面。
 */
import type { Ctx } from "../env.ts";
import { batch, rows, type Stmt, st } from "../lib/db.ts";
import { files, WAIT_DAYS } from "./store.ts";

const DAY = 86_400_000;
/** 一次清幾位。 */
const MOST = 200;
const IDS = "(SELECT value FROM json_each(?1))";
/**
 * 舊資料庫不會再多新的表，所以清單寫死。順序不能換：舊的有外鍵，指到別人的要先刪。
 * 只剩一串編號、看不出是誰的留著：看過哪一版說明、刪除申請、合併紀錄、誰審的。
 */
const MINE =
  "amway_field_values amway_review_requests profile_field_values profile_visibility member_numbers public_code_history notifications staff_roles staff_grants assist_scopes member_apps member_avatars social_links member_badge_sets member_passkeys passkeys passkey_challenges member_hglobal member_identities login_transfers oauth_authorization_codes oauth_refresh_tokens app_sessions login_sessions webhook_events".split(" ");
export const OLD_STEPS: string[] = [
  ...MINE.map((t) => `DELETE FROM ${t} WHERE member_id IN ${IDS}`),
  `DELETE FROM assist_scopes WHERE scope_type = 'member' AND value_norm IN ${IDS}`,
  `DELETE FROM sso_codes WHERE sso_id IN (SELECT id FROM device_sso WHERE member_id IN ${IDS})`, `DELETE FROM device_sso WHERE member_id IN ${IDS}`,
  `DELETE FROM spouse_candidates WHERE member_id IN ${IDS} OR candidate_member_id IN ${IDS}`,
  `DELETE FROM spouse_members WHERE binding_id IN (SELECT id FROM spouse_bindings WHERE initiator_id IN ${IDS} OR partner_id IN ${IDS})`,
  `DELETE FROM spouse_bindings WHERE initiator_id IN ${IDS} OR partner_id IN ${IDS}`,
  // 夫妻名單、人名簿寫著名字：整筆拿掉（併進這個帳號的那一筆也是他的）
  ...["couple_keys WHERE couple_id IN (SELECT id FROM couples", "couples"].map((t, i) => `DELETE FROM ${t} WHERE a_member_id IN ${IDS} OR b_member_id IN ${IDS} OR a_person_id IN ${IDS} OR b_person_id IN ${IDS}${i ? "" : ")"}`),
  ...["people_keys WHERE person_id IN (SELECT id FROM people", "people"].map((t, i) => `DELETE FROM ${t} WHERE id IN ${IDS} OR merged_into IN ${IDS}${i ? "" : ")"}`),
  `UPDATE audit_log SET detail = NULL WHERE detail IS NOT NULL AND (target_id IN ${IDS} OR actor_id IN ${IDS})`,
  // 和舊會員中心自己刪除帳號時一樣：留一列空殼；它漏掉的編號那三欄也清
  `UPDATE members SET status = 'deleted', amway_enabled = 0, google_sub = 'deleted:' || id, google_email = NULL, google_email_verified = 0, google_picture_url = NULL, display_name = NULL, avatar_url = NULL,
     avatar_source = 'none', reserved_number = NULL, reserved_number_country = NULL, own_numbers = NULL, last_login_at = NULL WHERE id IN ${IDS}`,
];

const cutOf = (c: Ctx): string => new Date(c.now.getTime() - WAIT_DAYS * DAY).toISOString();
/** 還沒從舊資料庫清掉的人。 */
const waiting = (c: Ctx) => rows<{ m: string }>(c.vault, "SELECT DISTINCT member_id AS m FROM deletions WHERE state = 'done' AND old_at IS NULL AND due_at <= ? LIMIT ?", cutOf(c), MOST);
export const oldDue = async (c: Ctx): Promise<boolean> => !!c.env.OLD_ID && (await waiting(c)).length > 0;

/** 從舊資料庫清掉，回清了幾位。失敗整批不算，排程會再試（backup/index.ts：一天最多六次，第三次寄信）。 */
export async function goneFromOld(c: Ctx): Promise<number> {
  const old = c.env.OLD_ID;
  if (!old) return 0;
  let n = 0;
  for (;;) {
    const who = (await waiting(c)).map((x) => x.m);
    if (!who.length) return n;
    const ids = JSON.stringify(who);
    await batch(old, OLD_STEPS.map((sql): Stmt => st(sql, ids)));
    await batch(c.vault, [st("UPDATE deletions SET old_at = ?1 WHERE state = 'done' AND old_at IS NULL AND member_id IN (SELECT value FROM json_each(?2))", c.at, ids)]);
    n += who.length;
  }
}

const WEEKLY = "backups/";
const KEEP_DAYS = 35;
/** 舊的每週備份滿 35 天就清掉；清完以後，每天只是看一眼「沒有了」。 */
export async function dropOldWeekly(c: Ctx): Promise<number> {
  const cut = new Date(c.now.getTime() - KEEP_DAYS * DAY).toISOString().slice(0, 10);
  let n = 0;
  for (;;) {
    const page = await files(c).list({ prefix: WEEKLY, limit: 1000 });
    // 檔名就是日期，照順序排：過期的一定在最前面
    const out = page.objects.map((o) => o.key).filter((k) => /^\d{4}-\d{2}-\d{2}\//.test(k.slice(WEEKLY.length)) && k.slice(WEEKLY.length) < cut);
    if (!out.length) return n;
    await files(c).delete(out);
    n += out.length;
  }
}
