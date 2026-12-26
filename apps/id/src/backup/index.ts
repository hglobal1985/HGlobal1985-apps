/**
 * 備份的排程：每分鐘看一眼，一次只做一件，做不完下一分鐘接著做。
 * 順序：有人要還原 → 今天的備份（台灣時間 03:40 以後）→ 每月演練 → 從舊備份拿掉已經刪除的人。
 */
import { BEFORE, type BackupRow, type MembersBackup } from "../../../../packages/shared/src/backup.ts";
import type { Ctx } from "../env.ts";
import type { Clock } from "../jobs/index.ts";
import { mailBosses } from "../jobs/mail.ts";
import { batch, row, rows, st } from "../lib/db.ts";
import { safeText } from "../lib/errors.ts";
import { drill } from "./drill.ts";
import { makeBackup, shrunk } from "./make.ts";
import { dropOldWeekly } from "./old.ts";
import { restoreBackup } from "./restore.ts";
import { scrub, scrubDue } from "./scrub.ts";
import { failed, type Left, rest, take, timer } from "./store.ts";

/** 每天幾點以後開始（避開行動大學的備份和其他夜間工作）。 */
const FROM = "03:40";
/** 失敗幾次就寄信、失敗幾次就不再試（隔天會重新開始）。 */
const TELL_AT = 3;
const GIVE_UP = 6;
const ORDER = ["real", "backup", "drill", "scrub"];

type Waiting = { kind: string; id: string; busy: string | null; tries: number };
type Work = { id: string; at: string; backup_id: string; by_id: string; state_json: string };

/** only＝停機中：只做有人排的還原，和還原以前先存的那一份。 */
export async function backupStep(c: Ctx, t: Clock, left: Left = timer(), only?: "restore"): Promise<void> {
  // 單獨在本機跑會員中心時沒有檔案桶
  if (!c.env.FILES) return;
  const list = await rows<Waiting>(c.vault, "SELECT 'backup' AS kind, id, busy, tries FROM backups WHERE done_at IS NULL UNION ALL SELECT kind, id, busy, tries FROM restores WHERE done_at IS NULL");
  // 上一輪還在做，或剛失敗過先停一下
  if (list.some((x) => x.busy && x.busy > c.at)) return;
  const todo = list.filter((x) => x.tries < GIVE_UP && (!only || x.kind === "real" || x.id.startsWith(BEFORE))).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.id < b.id ? -1 : 1))[0];
  if (todo) return void (await work(c, todo, left));
  if (only || `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}` < FROM) return;
  if (!(await row(c.vault, "SELECT 1 FROM backups WHERE id = ?", t.date))) {
    await batch(c.vault, [st("INSERT OR IGNORE INTO backups (id, at) VALUES (?, ?)", t.date, c.at)]);
    await work(c, { kind: "backup", id: t.date, busy: null, tries: 0 }, left);
  }
}

async function work(c: Ctx, x: Waiting, left: Left): Promise<void> {
  const tbl = x.kind === "backup" ? "backups" : "restores";
  const r = await take<Work>(c, tbl, x.id);
  if (!r) return;
  try {
    const done = await STEPS[x.kind]!(c, r, left);
    if (!done) await rest(c, tbl, x.id);
  } catch (e) {
    const why = safeText((e as Error)?.message);
    console.error(JSON.stringify({ event: "backup_failed", kind: x.kind, id: x.id, message: why }));
    if ((await failed(c, tbl, x.id, why)) === TELL_AT) await tell(c, `${LABEL[x.kind]}沒有做成（${x.id}）`, `已經試了 ${TELL_AT} 次。原因：${why}\n會再自動試幾次；隔天也會重新開始。`);
  }
}
const LABEL: Record<string, string> = { backup: "會員資料的備份", real: "會員資料的還原", drill: "會員資料的還原演練", scrub: "從舊備份拿掉已刪除的會員" };
/** 做一輪。回 true＝全部做完了。 */
const STEPS: Record<string, (c: Ctx, r: Work, left: Left) => Promise<boolean>> = {
  async backup(c, r, left) {
    if (!(await makeBackup(c, r.id, left))) return false;
    if (r.id.startsWith(BEFORE)) return true;
    await dropOldWeekly(c);
    const less = await shrunk(c, r.id);
    if (less) await tell(c, "會員資料突然變少了", `${less}。備份都還在，請看一下是不是出了問題。`);
    // 這個月還沒演練、有人刪掉滿三個星期：排在後面，下一分鐘開始
    const month = r.id.slice(0, 7);
    await batch(c.vault, [
      st("INSERT OR IGNORE INTO restores (id, kind, backup_id, at) VALUES (?, 'drill', ?, ?)", `drill-${month}`, r.id, c.at),
      ...((await scrubDue(c)) ? [st("INSERT OR IGNORE INTO restores (id, kind, at) VALUES (?, 'scrub', ?)", `scrub-${r.id}`, c.at)] : []),
    ]);
    return true;
  },
  real: (c, r, left) => restoreBackup(c, r, left),
  async drill(c, r, left) {
    const d = await drill(c, r, left);
    if (!d) return false;
    await done(c, r.id, d.ok, d.note);
    if (!d.ok) await tell(c, "會員資料的還原演練沒有成功", d.note);
    return true;
  },
  async scrub(c, r, left) {
    const n = await scrub(c, r, left);
    if (n === null) return false;
    await done(c, r.id, true, `從舊備份拿掉 ${n} 筆`, n);
    return true;
  },
};
const done = (c: Ctx, id: string, ok: boolean, note: string, n?: number) => batch(c.vault, [st("UPDATE restores SET done_at = ?, ok = ?, note = ?, n = COALESCE(?, n), busy = NULL WHERE id = ?", c.at, ok ? 1 : 0, note, n ?? null, id)]);
/** 寄信給超級管理員：同一天最多一封。 */
async function tell(c: Ctx, subject: string, text: string): Promise<void> {
  const slot = new Date(c.now.getTime() + 8 * 3_600_000).toISOString().slice(0, 10);
  const first = await row(c.vault, "INSERT INTO job_runs (name, slot, state, at) VALUES ('backup.mail', ?, 'ok', ?) ON CONFLICT DO NOTHING RETURNING slot", slot, c.at);
  if (first) await mailBosses(c, subject, text);
}

/** 給行動大學的「備份與還原」頁和健康看板看：最後一次什麼時候、幾筆、多大、有沒有成功。 */
export async function lastBackup(c: Ctx): Promise<MembersBackup> {
  type Raw = { id: string; at: string; done_at: string | null; rows: number; bytes: number; tables: number; note: string };
  const one = (more: string) => row<Raw>(c.vault, `SELECT id, at, done_at, rows, bytes, json_array_length(state_json) AS tables, note FROM backups WHERE id NOT LIKE '${BEFORE}%' ${more} ORDER BY id DESC LIMIT 1`);
  const [last, newest, drilled] = await Promise.all([
    one("AND done_at IS NOT NULL"), one(""),
    row<{ done_at: string; ok: number; note: string }>(c.vault, "SELECT done_at, ok, note FROM restores WHERE kind = 'drill' AND done_at IS NOT NULL ORDER BY at DESC LIMIT 1"),
  ]);
  const out = (x: Raw): BackupRow => ({ id: x.id, at: x.at, doneAt: x.done_at, tables: x.tables, rows: x.rows, bytes: x.bytes, keep: null, note: x.note });
  return { last: last && out(last), bad: newest && !newest.done_at && newest.note ? newest.note : "", drill: drilled && { at: drilled.done_at, ok: drilled.ok === 1, note: drilled.note } };
}
