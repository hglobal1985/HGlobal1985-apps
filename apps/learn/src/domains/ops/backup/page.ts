/** 後台「備份與還原」：有哪幾份、裡面有什麼、和現在差多少、放回去；健康看板的兩盞燈。 */
import { type BackupDetail, type BackupDiff, type BackupPart, type BackupRow, BACKUP_GROUPS, type BackupsPage, type BackupTable, BEFORE, type Check, clip, groupOf, keepBackups, type MembersBackup, NO_RESTORE, type RestoreMode, type RestoreRow, rowsIn, settingName, twDay } from "../../../shared.ts";
import { type Cell, compareRows, shapeOf } from "../../../../../../packages/shared/src/backup-io.ts";
import type { Base } from "../../../kernel/base.ts";
import type { Ctx } from "../../../kernel/ctx.ts";
import { many, parse, row, st, write } from "../../../kernel/db.ts";
import { fail, newId, notFound } from "../../../kernel/http.ts";
import { queued } from "../../../kernel/jobs.ts";
import { allTables, dbOf } from "../../../kernel/tables.ts";
import { isShut } from "../../locker/see.ts";
import { startDrill } from "./drill.ts";
import { goneNow, without } from "./gone.ts";
import { startBackup } from "./make.ts";
import { readFile } from "./restore.ts";

const LINK = "/admin/backups";
type Raw = { id: string; at: string; done_at: string | null; rows: number; bytes: number; tables: number };
type RawRestore = { id: string; kind: string; backup_id: string; by_id: string; at: string; done_at: string | null; ok: number | null; n: number; note: string };
type RawJob = { kind: string; status: string; note: string };
const LIST = "SELECT id, at, done_at, rows, bytes, json_array_length(state_json) tables FROM backups";
const backupRow = (x: Raw, keep: ReturnType<typeof keepBackups>): BackupRow => ({ id: x.id, at: x.at, doneAt: x.done_at, tables: x.tables, rows: x.rows, bytes: x.bytes, keep: keep.get(x.id) ?? null, note: "" });

/** 會員中心自己的備份：問它最後一次什麼時候、有沒有成功。null＝它現在沒有回答（不是沒有備份）。 */
const membersBackup = (b: Base): Promise<MembersBackup | null> => b.id.call<MembersBackup>("backup/last").catch(() => null);

export async function backupsPage(c: Ctx): Promise<BackupsPage> {
  const members = membersBackup(c);
  const last = (kind: string) => st(c.db, "SELECT id, kind, backup_id, by_id, at, done_at, ok, n, note FROM restores WHERE kind = ? ORDER BY at DESC LIMIT 12", kind);
  const [list, real, drill, tidy, jobs] = await many<[Raw, RawRestore, RawRestore, RawRestore, RawJob]>(
    c.db, st(c.db, LIST), last("real"), last("drill"), last("scrub"), st(c.db, "SELECT kind, status, note FROM jobs WHERE status IN ('wait', 'run', 'fail') AND kind IN ('ops.backup', 'ops.restore', 'ops.drill', 'ops.scrub')"),
  );
  const who = await c.roster.cards(real.map((r) => r.by_id));
  const keep = keepBackups(list.filter((x) => x.done_at));
  const LABEL: Record<string, string> = { "ops.backup": "正在備份", "ops.restore": "正在放回去", "ops.drill": "正在演練還原", "ops.scrub": "正在把刪除帳號的人從舊備份拿掉" };
  const tidied = tidy.find((x) => x.done_at);
  const bad = new Map(jobs.filter((x) => x.status === "fail").map((x) => [x.kind, x.note]));
  const now = jobs.find((x) => x.status !== "fail");
  const out = (r: RawRestore): RestoreRow => {
    const kind = r.kind === "drill" ? "ops.drill" : "ops.restore";
    // 還沒做完，可是已經沒有工作在做了＝試了好幾次都不行。
    const dead = !r.done_at && !jobs.some((x) => x.kind === kind && x.status !== "fail");
    return { id: r.id, backup: r.backup_id, by: who.get(r.by_id)?.name ?? "", at: r.at, doneAt: r.done_at, ok: dead ? false : r.ok === null ? null : r.ok === 1, n: r.n, note: dead ? `沒有做完${bad.get(kind) ? `：${bad.get(kind)}` : ""}` : r.note };
  };
  return {
    members: await members,
    list: list.sort((a, b) => (a.at < b.at ? 1 : -1)).map((x) => ({ ...backupRow(x, keep), note: x.done_at ? "" : bad.has("ops.backup") ? `沒有做完：${bad.get("ops.backup")}` : "還在做" })),
    restores: real.map(out), drills: drill.map(out), scrub: tidied ? { at: tidied.done_at!, note: tidied.note } : null,
    doing: now ? `${LABEL[now.kind]}${now.note ? `：${now.note}` : ""}` : "",
  };
}
async function oneOf(c: Ctx): Promise<{ raw: Raw; tables: BackupTable[] }> {
  const id = c.params.id!;
  const raw = await row<Raw & { state_json: string }>(c.db, `${LIST.replace(" FROM", ", state_json FROM")} WHERE id = ?`, id);
  if (!raw?.done_at) return notFound("這一份備份");
  return { raw, tables: parse<BackupTable[]>(raw.state_json, []) };
}
const partOf = (t: string): string => groupOf(t, allTables()[t]?.domain ?? "");
export async function backupDetail(c: Ctx): Promise<BackupDetail> {
  const { raw, tables } = await oneOf(c);
  const parts = BACKUP_GROUPS.map((g): BackupPart => {
    const mine = tables.filter((t) => partOf(t.t) === g.key).map((t) => ({ t: t.t, what: allTables()[t.t]?.what ?? t.t, rows: rowsIn(t), ...(NO_RESTORE[t.t] ? { no: NO_RESTORE[t.t] } : {}) }));
    return { key: g.key, label: g.label, icon: g.icon, rows: mine.reduce((a, t) => a + t.rows, 0), tables: mine.sort((a, b) => b.rows - a.rows) };
  });
  return { backup: { ...backupRow(raw, keepBackups([raw])), keep: null }, parts: parts.filter((p) => p.tables.length) };
}
/** 選了哪幾張：整類，或其中幾張；不能放回去的先拿掉。 */
const chosen = (tables: BackupTable[], part: string, only: readonly string[]): BackupTable[] => tables.filter((t) => partOf(t.t) === part && (!only.length || only.includes(t.t)) && !NO_RESTORE[t.t]);
const TITLE = ["title", "name", "display_name", "label", "body", "text", "address"];
/** 這幾張裡的文字是會員自己的（檔名、訊息、通知、文件裡的字），管理的人也不看：只寫是誰的、哪一種資料。 */
const OWN = new Set(["undo", "uploads", "download_tickets", "downloads", "line_codes", "line_inbox", "line_undos", "chat_line_log", "notices", "previews", "preview_pages", "pic_texts"]);
/** 每一筆寫成看得懂的：有名稱就寫名稱，沒有的寫「哪一位・哪一門課・哪一段教材」。會員私密的檔案、資料夾不寫名稱。 */
async function sayRows(c: Ctx, table: string, cols: readonly string[], list: readonly Cell[][]): Promise<string[]> {
  if (table === "settings") return list.map((r) => settingName(String(r[0])));
  const of = (r: readonly Cell[], col: string): string => String(r[cols.indexOf(col)] ?? "");
  const whose = (r: readonly Cell[]): string => of(r, "member_id") || of(r, "owner_id");
  const locker = table === "locker_files" || table === "locker_folders";
  const quiet = (r: readonly Cell[]): boolean => OWN.has(table) || (locker && isShut({ owner_id: of(r, "owner_id"), level: of(r, "level"), rule_json: of(r, "rule_json") }));
  const [cat, cards] = await Promise.all([c.catalog(), c.roster.cards(list.map(whose))]);
  return list.map((r) => {
    const name = quiet(r) ? "" : TITLE.map((k) => of(r, k)).find(Boolean);
    const all = [cards.get(whose(r))?.name, name ?? cat.courses.get(of(r, "course_id"))?.title, cat.lessons.get(of(r, "lesson_id"))?.title];
    return clip([...new Set(all.filter(Boolean))].join("・") || (allTables()[table]?.what ?? table), 60);
  });
}

/** 和現在比對：一次比一份檔案，畫面自己接著問下一份。 */
export async function backupDiff(c: Ctx): Promise<BackupDiff> {
  const { raw, tables } = await oneOf(c);
  const files = chosen(tables, c.q("part") ?? "", (c.q("only") ?? "").split(",").filter(Boolean)).flatMap((t) => t.files.map((f) => ({ t, f })));
  const at = c.qn("at", 0, 0, 1_000_000);
  const now = files[at];
  if (!now) return { next: null, files: files.length, n: 0, missing: 0, changed: 0, examples: [] };
  const db = dbOf(c.env, allTables()[now.t.t]?.db);
  const [shape, { cols, rows: all }, gone] = await Promise.all([shapeOf(db, now.t.t), readFile(c, raw.id, now.f.f), goneNow(c)]);
  // 刪除過帳號的人不會放回去，也不算「不見了」。
  const rows = without(now.t.t, cols, all, gone)?.rows ?? all;
  if (!shape) return fail(409, "gone", `現在的網站已經沒有「${allTables()[now.t.t]?.what ?? now.t.t}」`);
  const d = await compareRows(db, now.t.t, shape, cols, rows);
  const ex = [...d.missing.slice(0, 20), ...d.changed.slice(0, 20)].map((i) => rows[i]!);
  const say = await sayRows(c, now.t.t, cols, ex);
  return { next: at + 1 < files.length ? at + 1 : null, files: files.length, n: rows.length, missing: d.missing.length, changed: d.changed.length, examples: ex.map((_, i) => ({ t: now.t.t, k: `${at}.${i}`, title: say[i]!, missing: i < Math.min(20, d.missing.length) })) };
}
export async function startRestore(c: Ctx): Promise<{ id: string }> {
  const { raw, tables } = await oneOf(c);
  const b = await c.body<{ part?: string; only?: string[]; mode?: RestoreMode; ok?: string }>();
  if (String(b.ok ?? "").trim().toLowerCase() !== "ok") return fail(400, "need_ok", "請輸入 ok 確認");
  const list = chosen(tables, String(b.part ?? ""), Array.isArray(b.only) ? b.only.map(String) : []);
  if (!list.length) return fail(400, "bad_input", "請選要放回去的資料");
  const label = b.only?.length ? list.map((t) => allTables()[t.t]?.what ?? t.t).join("、") : (BACKUP_GROUPS.find((g) => g.key === b.part)?.label ?? "");
  const id = newId("rs");
  const q = queued(c, { kind: "ops.restore", key: `restore:${id}`, payload: { id } });
  await write(c.db, [
    st(c.db, "INSERT INTO restores (id, kind, backup_id, by_id, at, note, state_json) VALUES (?, 'real', ?, ?, ?, ?, ?)", id, raw.id, c.me.id, c.now, "排隊中", JSON.stringify({ tables: list.map((t) => t.t), label, mode: b.mode === "all" ? "all" : "missing" })),
    q.stmt,
  ]);
  await q.wake();
  return { id };
}
/** 現在就備份一次、演練一次。 */
export async function backupNow(c: Ctx): Promise<{ id: string }> {
  const t = new Date(c.ms + 8 * 3600_000).toISOString();
  const id = `${t.slice(0, 10)}-${t.slice(11, 13)}${t.slice(14, 16)}`;
  await startBackup(c, id);
  return { id };
}
export async function drillNow(c: Ctx): Promise<{ id: string }> {
  const id = newId("dr");
  if (!(await startDrill(c, id, c.me.id))) return fail(409, "no_backup", "還沒有備份可以演練，先按「現在備份一次」");
  return { id };
}

const clock = (at: string): string => new Date(Date.parse(at) + 8 * 3600_000).toISOString().slice(11, 16);
const dayWord = (at: string, now: number): string => (twDay(Date.parse(at)) === twDay(now) ? "今天" : twDay(Date.parse(at)) === twDay(now - 86_400_000) ? "昨天" : `${Number(twDay(Date.parse(at)).slice(5, 7))} 月 ${Number(twDay(Date.parse(at)).slice(8))} 日`);
const lastBackup = (b: Base) => row<{ id: string; done_at: string; rows: number }>(b.db, `SELECT id, done_at, rows FROM backups WHERE done_at IS NOT NULL AND id NOT LIKE '${BEFORE}%' ORDER BY at DESC LIMIT 1`);
const hoursOf = (b: Base, at: string): number => (b.ms - Date.parse(at)) / 3600_000;
/** 主動提醒：超過 30 小時沒有備份成功，或第一次就做不成。備份好了才會再算新的一次，不會每天都講。 */
export async function backupLate(b: Base): Promise<{ k: string; label: string }[]> {
  const [last, id] = await Promise.all([lastBackup(b), membersBackup(b)]);
  const late = (at: string, k: string, whose: string) => (hoursOf(b, at) > 30 ? [{ k, label: `${whose}上一次成功是 ${dayWord(at, b.ms)} ${clock(at)}` }] : []);
  const never = !last && (await row(b.db, "SELECT 1 FROM jobs WHERE kind = 'ops.backup' AND status = 'fail'"));
  return [
    ...(last ? late(last.done_at, last.id, "") : never ? [{ k: "first", label: "第一次備份就沒有做成" }] : []),
    ...(id?.last?.doneAt ? late(id.last.doneAt, `id-${id.last.id}`, "會員資料") : id?.bad ? [{ k: "id-first", label: "會員資料第一次備份就沒有做成" }] : []),
  ];
}
type Lamp = Pick<Check, "state" | "text">;
function lampOf(b: Base, last: { at: string; rows: number } | null): Lamp {
  if (!last) return { state: "unknown", text: "還沒有備份過，明天凌晨會做第一次" };
  const hours = hoursOf(b, last.at);
  return { state: hours <= 27 ? "ok" : hours <= 51 ? "warn" : "bad", text: `${dayWord(last.at, b.ms)} ${clock(last.at)} 備份好了，${last.rows.toLocaleString("en-US")} 筆${hours > 27 ? "；之後沒有再備份成功" : ""}` };
}
/** 健康看板的燈：多久沒有備份成功。 */
export async function backupCheck(b: Base): Promise<Check> {
  const last = await lastBackup(b);
  return { key: "backup", label: "每天備份", link: LINK, ...lampOf(b, last && { at: last.done_at, rows: last.rows }) };
}
/** 會員資料是會員中心自己備份的。 */
export async function membersCheck(b: Base): Promise<Check> {
  const base = { key: "backup-id", label: "會員資料每天備份", link: LINK };
  const id = await membersBackup(b);
  if (!id) return { ...base, state: "unknown", text: "會員中心現在沒有回答" };
  const lamp = lampOf(b, id.last?.doneAt ? { at: id.last.doneAt, rows: id.last.rows } : null);
  return { ...base, ...lamp, ...(id.bad ? { state: lamp.state === "ok" ? "warn" : "bad", text: `今天還沒有做成：${id.bad}` } : {}) };
}
/** 健康看板的燈：這個月有沒有真的還原過一次。 */
export async function drillCheck(b: Base): Promise<Check> {
  const base = { key: "drill", label: "每月還原演練", link: LINK };
  const last = await row<{ done_at: string; ok: number; note: string }>(b.db, "SELECT done_at, ok, note FROM restores WHERE kind = 'drill' AND done_at IS NOT NULL ORDER BY at DESC LIMIT 1");
  if (!last) return { ...base, state: "unknown", text: "還沒有演練過，每個月 1 日自動做一次" };
  const days = (b.ms - Date.parse(last.done_at)) / 86_400_000;
  return { ...base, state: !last.ok ? "bad" : days > 40 ? "warn" : "ok", text: `${dayWord(last.done_at, b.ms)}${last.ok ? "成功" : "沒有成功"}：${last.note}` };
}
/** 每月 1 日排程用的編號：同一個月不會做兩次。 */
export const drillId = (now: number): string => `drill-${twDay(now).slice(0, 7)}`;
export const todayId = (): string => twDay();
