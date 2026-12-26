/**
 * 刪除帳號滿三個星期，還留著的舊備份也把他拿掉（負責：3 後台）：打開每一份檔案，拿掉他的那幾筆，再存回去。
 * 一輪只看幾份檔案，做到哪都記著，下一輪接著做。別的備份工作要動檔案時先讓它做。
 */
import { type BackupTable, addDays, iso, rowsIn, SCRUB_DAYS, twDay } from "../../../shared.ts";
import { pack, rowsOf, textOf } from "../../../../../../packages/shared/src/backup-io.ts";
import type { Base } from "../../../kernel/base.ts";
import { parse, row, rows, run } from "../../../kernel/db.ts";
import { enqueue, type Job, type JobOut } from "../../../kernel/jobs.ts";
import { goneList, type Lost, PARENTS, sinceThen, touches, UNDER, withOld, without } from "./gone.ts";
import { folder, writeManifest } from "./make.ts";
import { tablesOf } from "./restore.ts";

/** 一輪最多看幾份檔案。 */
const MOST = 120;
const OTHERS = ["ops.backup", "ops.restore", "ops.drill"];
/** 刪除日在 after 之後、until 以前的，這一次一起拿掉。 */
type State = { after: string; until: string; n: number; people?: number; who?: string[]; list?: string[]; at?: number; table?: number; file?: number; lost?: Lost };

/** 這幾種工作現在有沒有在做（wait＝排著隊、run＝正在跑）。 */
const active = (b: Base, kinds: readonly string[], ...states: ("wait" | "run")[]): Promise<unknown> =>
  row(b.db, "SELECT 1 AS x FROM jobs WHERE kind IN (SELECT value FROM json_each(?)) AND status IN (SELECT value FROM json_each(?)) LIMIT 1", JSON.stringify(kinds), JSON.stringify(states));
/** 舊備份正在整理的時候，備份、還原、演練先等一下，才不會讀到改到一半的檔案。 */
export const calm = <P,>(work: (j: Job, p: P) => Promise<JobOut>) => async (j: Job, p: P): Promise<JobOut> => ((await active(j, ["ops.scrub"], "run")) ? { again: 30, note: "等舊備份整理好" } : work(j, p));

/** 每天看一次：有沒有人刪掉滿三個星期、還沒從舊備份拿掉。 */
export async function startScrub(b: Base): Promise<string> {
  let id = (await row<{ id: string }>(b.db, "SELECT id FROM restores WHERE kind = 'scrub' AND done_at IS NULL ORDER BY at DESC LIMIT 1"))?.id;
  if (!id) {
    const until = addDays(twDay(b.ms), -SCRUB_DAYS);
    const after = (await row<{ d: string | null }>(b.db, "SELECT MAX(json_extract(state_json, '$.until')) AS d FROM restores WHERE kind = 'scrub'"))?.d ?? "";
    if (![...(await goneList(b)).values()].some((day) => day > after && day <= until)) return "沒有要拿掉的";
    id = `scrub-${until}`;
    await run(b.db, "INSERT OR IGNORE INTO restores (id, kind, backup_id, by_id, at, state_json) VALUES (?, 'scrub', '', '', ?, ?)", id, iso(Date.now()), JSON.stringify({ after, until, n: 0 } satisfies State));
  }
  await enqueue(b, { kind: "ops.scrub", key: `scrub:${id}`, payload: { id } });
  return "開始整理舊備份";
}
/** 這一次要拿掉誰、要看哪幾份備份（刪除以後才做的裡面本來就沒有他）。 */
async function begin(j: Job, s: State): Promise<void> {
  const mine = [...(await goneList(j))].filter(([, day]) => day > s.after && day <= s.until);
  const last = mine.map(([, day]) => day).sort().at(-1) ?? "";
  s.people = mine.length;
  s.who = [...withOld(mine.map(([id]) => id), (await sinceThen(j)).into)];
  s.list = (await rows<{ id: string }>(j.db, "SELECT id FROM backups WHERE done_at IS NOT NULL AND at < ? ORDER BY at", `${addDays(last || s.until, 2)}T00:00:00.000Z`)).map((x) => x.id);
}

export async function scrubJob(j: Job, p: { id: string }): Promise<JobOut> {
  if (await active(j, OTHERS, "wait", "run")) return { again: 300, note: "等別的備份工作做完" };
  await j.guard();
  const r = await row<{ done_at: string | null; state_json: string }>(j.db, "SELECT done_at, state_json FROM restores WHERE id = ?", p.id);
  if (!r || r.done_at) return { note: "已經做完了" };
  const s = parse<State>(r.state_json, { after: "", until: "", n: 0 });
  if (!s.list) await begin(j, s);
  const [who, list] = [new Set(s.who), s.list!];
  const save = async (): Promise<string> => {
    const note = `整理到第 ${s.at! + 1} 份，一共 ${list.length} 份`;
    await run(j.db, "UPDATE restores SET state_json = ?, n = ?, note = ? WHERE id = ?", JSON.stringify(s), s.n, note, p.id);
    return note;
  };
  let seen = 0;
  for (s.at ??= 0; s.at < list.length; s.at++) {
    const id = list[s.at]!;
    // 每次都重新讀：放太久被清掉的就沒有了，跳過。
    const tables = await tablesOf(j, id);
    const order = [...tables.filter((t) => touches(t.t) && !UNDER[t.t]), ...tables.filter((t) => UNDER[t.t])];
    s.lost ??= {};
    let dirty = false;
    const keep = async (): Promise<void> => {
      if (!dirty) return;
      await writeManifest(j, id, tables);
      await run(j.db, "UPDATE backups SET state_json = ?, rows = ?, bytes = ? WHERE id = ?", JSON.stringify(tables), tables.reduce((a, t) => a + rowsIn(t), 0), tables.flatMap((t) => t.files).reduce((a, f) => a + f.b, 0), id);
    };
    for (s.table ??= 0; s.table < order.length; s.table++, s.file = 0) {
      const t = order[s.table]!;
      const words = UNDER[t.t] ? (s.lost[UNDER[t.t]!.of] ?? []) : [...who];
      if (!words.length) continue;
      for (s.file ??= 0; s.file < t.files.length; s.file++) {
        if (seen >= MOST || j.left() < 60_000) {
          await keep();
          return { again: 1, note: await save() };
        }
        seen++;
        // 先記下要拿掉哪幾筆再存檔案：存到一半中斷了，掛在底下的表也不會漏。
        const did = await clean(j, folder(id), t, s.file, words, who, s.lost, PARENTS.has(t.t) ? save : null);
        s.n += did.n;
        dirty ||= did.dirty;
      }
    }
    await keep();
    Object.assign(s, { table: 0, file: 0, lost: {} });
  }
  const note = s.n ? `${s.people} 個刪除帳號的人，從 ${list.length} 份舊備份裡拿掉 ${s.n.toLocaleString("en-US")} 筆` : `${s.people} 個刪除帳號的人，舊備份裡沒有他們的資料`;
  // 做完就不用再記著是誰。
  await run(j.db, "UPDATE restores SET done_at = ?, ok = 1, n = ?, note = ?, state_json = ? WHERE id = ?", iso(Date.now()), s.n, note, JSON.stringify({ after: s.after, until: s.until, n: s.n }), p.id);
  return { note };
}
/** 一份檔案：裡面沒有他們就不動；有就拿掉再存回同一個檔名。 */
async function clean(j: Job, at: string, t: BackupTable, i: number, words: readonly string[], who: ReadonlySet<string>, lost: Lost, first: (() => Promise<unknown>) | null): Promise<{ n: number; dirty: boolean }> {
  const f = t.files[i]!;
  const file = await j.env.MEDIA.get(at + f.f);
  if (!file) return { n: 0, dirty: false };
  const old = await file.arrayBuffer();
  const text = await textOf(old);
  const { cols, rows: list } = words.some((x) => text.includes(x)) ? rowsOf(text) : { cols: [], rows: null };
  const next = list && without(t.t, cols, list, who, lost);
  if (!next) {
    // 上一輪存好檔案、還沒記下筆數就中斷了：照檔案裡真的有幾筆補記。
    const n = text.split("\n").length - 1;
    if (n === f.n && old.byteLength === f.b) return { n: 0, dirty: false };
    t.files[i] = { ...f, n, b: old.byteLength };
    return { n: 0, dirty: true };
  }
  await first?.();
  const data = await pack(t.t, cols, next.rows);
  await j.env.MEDIA.put(at + f.f, data, { httpMetadata: { contentType: "application/gzip" } });
  t.files[i] = { ...f, n: next.rows.length, b: data.byteLength };
  return { n: next.n, dirty: true };
}
