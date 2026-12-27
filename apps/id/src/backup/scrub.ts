/**
 * 刪除帳號以後，還留著的舊備份也要跟著清掉那個人（最晚 35 天）：打開每一份檔案，拿掉他的那幾筆，再存回去。
 * 刪掉的前三個星期先不動：誤刪的還救得回來。拿掉哪些東西和 members/state.ts 的 goneWork 是同一套登記（tables.ts）。
 */
import type { BackupTable } from "../../../../packages/shared/src/backup.ts";
import type { Cell } from "../../../../packages/shared/src/backup-io.ts";
import type { Ctx } from "../env.ts";
import { batch, rows, st } from "../lib/db.ts";
import { shellOf } from "../members/state.ts";
import { type DbName, TABLES } from "../tables.ts";
import { goneFromOld, oldDue } from "./old.ts";
import { type Left, readFile, readManifest, sizeOf, STOP, WAIT_DAYS, writeFile, writeManifest } from "./store.ts";

const DAY = 86_400_000;

/** 有沒有人刪掉滿三個星期、還沒從舊備份（和封存的舊資料庫）裡拿掉。 */
export async function scrubDue(c: Ctx): Promise<boolean> {
  const cut = new Date(c.now.getTime() - WAIT_DAYS * DAY).toISOString();
  return (await rows(c.vault, "SELECT 1 FROM deletions WHERE state = 'done' AND scrubbed_at IS NULL AND due_at <= ? LIMIT 1", cut)).length > 0 || oldDue(c);
}

/** 要拿掉的人；他們自己那一筆換成什麼樣子的空殼（沒有寫的人，那一筆整個拿掉）；和他們有關的合併；他們在這一份備份裡叫什麼名字。 */
export type Out = { gone: Set<string>; shells: Map<string, (p: Record<string, unknown>) => Record<string, Cell>>; merges: Set<string>; names: string[] };
/** 和這些人有關的合併。 */
export const mergesOf = async (c: Ctx, ids: readonly string[]): Promise<Set<string>> =>
  new Set((await rows<{ id: string }>(c.vault, "SELECT m.id FROM json_each(?1) j JOIN merges m ON m.kept = j.value UNION SELECT m.id FROM json_each(?1) j JOIN merges m ON m.dropped = j.value", JSON.stringify(ids))).map((m) => m.id));
type State = { list?: string[]; at: number; table: number; file: number; n: number };

/** 回一共拿掉幾筆；null＝時間到了，下一輪接著做。 */
export async function scrub(c: Ctx, r: { id: string; at: string; state_json: string }, left: Left): Promise<number | null> {
  const s: State = { at: 0, table: 0, file: 0, n: 0, ...(JSON.parse(r.state_json) as Partial<State>) };
  await goneFromOld(c);
  // 開始那一刻以前刪掉的，一次一起拿掉；之後才做的備份裡本來就沒有他們。後來又回來的人，只清他回來以前的那幾份
  const gone = new Map((await rows<{ m: string; back: string }>(c.vault, "SELECT member_id AS m, MAX(COALESCE(back_at, '9')) AS back FROM deletions WHERE state = 'done' AND scrubbed_at IS NULL AND due_at <= ? GROUP BY member_id", r.at)).map((x) => [x.m, x.back]));
  if (!gone.size) return s.n;
  s.list ??= (await rows<{ id: string }>(c.vault, "SELECT id FROM backups WHERE done_at IS NOT NULL AND at <= ? ORDER BY at", r.at)).map((x) => x.id);
  const [now, merges] = await Promise.all([rows<Record<string, Cell>>(c.roster, "SELECT p.* FROM json_each(?) j JOIN persons p ON p.id = j.value", JSON.stringify([...gone.keys()])), mergesOf(c, [...gone.keys()])]);
  const shells: Out["shells"] = new Map(now.map((p) => [String(p.id), p.state === "gone" ? () => p : shellOf]));
  const save = () => batch(c.vault, [st("UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), s.n, `清到第 ${s.at + 1} 份，一共 ${s.list!.length} 份`, r.id)]);
  for (; s.at < s.list.length; s.at++, s.table = 0) {
    const m = await readManifest(c, s.list[s.at]!);
    if (!m) continue;
    const out: Out = { gone: new Set([...gone].filter(([, back]) => m.at <= back).map(([id]) => id)), shells, merges, names: [] };
    let dirty = false;
    // 人的那一張最後才清：要先知道他叫什麼名字，才找得到「配偶的名字裡有他」那種
    const order = [...m.tables].sort((a, b) => Number(a.t === "persons") - Number(b.t === "persons"));
    out.names = await namesIn(c, m.id, order.at(-1)!, out.gone);
    const keep = async () => {
      if (!dirty) return;
      const { rows: n, bytes } = sizeOf(m.tables);
      await writeManifest(c, m);
      await batch(c.vault, [st("UPDATE backups SET state_json = ?, rows = ?, bytes = ? WHERE id = ?", JSON.stringify(m.tables), n, bytes, m.id)]);
    };
    for (; s.table < order.length; s.table++, s.file = 0) {
      const t = order[s.table]!;
      if (!touches(t)) continue;
      for (; s.file < t.files.length; s.file++) {
        if (left() < STOP) {
          await keep();
          await save();
          return null;
        }
        const f = t.files[s.file]!;
        const { cols, rows: data } = await readFile(c, m.id, f.f);
        const next = without(t, cols, data, out);
        if (!next) continue;
        s.n += next.n;
        t.files[s.file] = await writeFile(c, m.id, t.t, cols, next.rows, f.f);
        dirty = true;
      }
    }
    await keep();
  }
  await batch(c.vault, [st("UPDATE deletions SET scrubbed_at = ? WHERE state = 'done' AND scrubbed_at IS NULL AND due_at <= ?", c.at, r.at)]);
  return s.n;
}

/** 他們在這一份備份裡的本名。 */
export async function namesIn(c: Ctx, id: string, t: BackupTable, gone: ReadonlySet<string>): Promise<string[]> {
  const out = new Set<string>();
  for (const f of t.files) {
    const { cols, rows: data } = await readFile(c, id, f.f);
    for (const r of data) if (gone.has(String(r[cols.indexOf("id")])) && r[cols.indexOf("state")] !== "gone") for (const k of ["legal_name", "short"]) if (String(r[cols.indexOf(k)] ?? "").length > 1) out.add(String(r[cols.indexOf(k)]));
  }
  return [...out];
}
/** 登記裡看不出來、但內容跟著人走的表。 */
const MORE = ["held_rows", "persons", "changes", "dists", "dist_numbers", "merge_rows", "outbox"];
const touches = (t: BackupTable): boolean => MORE.includes(t.t) || Object.values(TABLES[t.db as DbName]?.[t.t]?.members ?? {}).some((m) => m.gone !== "stay");

/** 拿掉以後剩下的；沒有他們的資料是 null（不用重存）。n＝動到幾筆。 */
export function without(t: Pick<BackupTable, "db" | "t">, cols: readonly string[], data: readonly Cell[][], out: Out): { rows: Cell[][]; n: number } | null {
  const at = (name: string): number => cols.indexOf(name);
  const is = (r: readonly Cell[], col: string): boolean => at(col) >= 0 && out.gone.has(String(r[at(col)] ?? ""));
  const rules = Object.entries(TABLES[t.db as DbName]?.[t.t]?.members ?? {});
  let n = 0;
  const change = (r: readonly Cell[], patch: Record<string, Cell>): Cell[] => {
    n++;
    return r.map((v, i) => (cols[i]! in patch ? patch[cols[i]!]! : v));
  };
  const one = (r: Cell[]): Cell[] | null => {
    // 本人那一筆換成空殼；併進來又跟著刪掉的，整筆拿掉
    if (t.t === "persons" && is(r, "id")) {
      const shell = out.shells.get(String(r[at("id")]));
      return shell ? change(r, shell(Object.fromEntries(cols.map((k, i) => [k, r[i]])))) : null;
    }
    if (t.t === "persons" && is(r, "merged_into")) return null;
    if ((t.t === "dists" && is(r, "id")) || (t.t === "dist_numbers" && is(r, "dist"))) return null;
    if (t.t === "merge_rows" && out.merges.has(String(r[at("merge")]))) return null;
    // 他刪除以後鎖著的那一份（別人鎖著的那一份裡只有他的編號，不用動）
    if (t.t === "held_rows" && is(r, "member_id")) return null;
    if (t.t === "outbox" && [...out.gone].some((id) => String(r[at("work_json")]).includes(id))) return null;
    if (rules.some(([col, m]) => m.gone === "delete" && is(r, col))) return null;
    // 配偶身上的「王○○和他」。別人自己收到的通知、自己打的字裡提到他，算別人的，和正式資料一樣留著
    const says = (col: string): boolean => out.names.some((x) => String(r[at(col)] ?? "").includes(x));
    if (t.t === "person_names" && r[at("kind")] === "couple" && says("name")) return null;
    const blank: Record<string, Cell> = Object.fromEntries(rules.filter(([col, m]) => m.gone === "blank" && is(r, col)).map(([col]) => [col, null]));
    if (t.t === "dists" && says("label")) blank.label = null;
    if (t.t === "uplines" && "target_id" in blank && r[at("state")] === "linked") blank.state = "text";
    if (t.t === "changes" && is(r, "member_id") && (r[at("old_json")] || r[at("new_json")] || r[at("row_json")] !== "{}")) Object.assign(blank, { old_json: null, new_json: null, row_json: "{}" });
    return Object.keys(blank).length ? change(r, blank) : r;
  };
  const rowsLeft = data.map((r) => one(r as Cell[])).filter((r) => r !== null);
  n += data.length - rowsLeft.length;
  return n ? { rows: rowsLeft, n } : null;
}
