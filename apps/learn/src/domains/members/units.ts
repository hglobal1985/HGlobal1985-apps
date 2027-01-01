/**
 * 會員中心把兩個中心合在一起（或又拆開）時，這裡存的中心編號、課程網址跟著換。
 * 名冊的每個中心帶著「併進來的舊編號」（Unit.was），和「已經換好的」比一次就知道差什麼：漏了、重做都會對到一樣的結果。
 */
import type { Base } from "../../kernel/base.ts";
import { parse, row, run, st } from "../../kernel/db.ts";
import { allTables, mergeKey, mergeUnit, splitUnit } from "../../kernel/tables.ts";
import { bump } from "../../kernel/versions.ts";
import { iso } from "../../shared.ts";
import { commit } from "../studio/bulk.ts";
import { fillScope } from "../studio/urls.ts";

const keyOf = (from: string, to: string): string => `unit:${mergeKey(from, to)}`;

/** 回換了幾個中心。 */
export async function followUnits(b: Base): Promise<number> {
  const want = new Map((await b.roster.units()).flatMap((u) => (u.was ?? []).map((old) => [old, u.id] as const)));
  const done = new Map(Object.entries(parse<Record<string, string>>((await row<{ v: string }>(b.db, "SELECT units_json AS v FROM follow WHERE id = 1"))?.v, {})));
  const keep = () => run(b.db, "UPDATE follow SET units_json = ? WHERE id = 1", JSON.stringify(Object.fromEntries(done)));
  let n = 0;
  // 先拆開的：甲併進乙、乙又併進丙的時候，甲要先回到甲，再併進丙
  for (const [from, to] of [...done].reverse()) {
    if (want.get(from) === to) continue;
    await splitUnit(b.env, allTables(), keyOf(from, to), to);
    await renumber(b, to, from);
    done.delete(from);
    await keep();
    n++;
  }
  for (const [from, to] of want) {
    if (done.has(from)) continue;
    await mergeUnit(b.env, allTables(), from, to, keyOf(from, to), iso(Date.now()));
    // 後台設定裡寫的也換（每月課表提醒哪些中心…）
    await run(b.db, "UPDATE settings SET value_json = replace(value_json, ?1, ?2) WHERE instr(value_json, ?1) > 0", JSON.stringify(from), JSON.stringify(to));
    await renumber(b, from, to);
    done.set(from, to);
    await keep();
    n++;
  }
  if (n) b.mem.slots.delete("units");
  return n + (await sameNames(b));
}
/** 主辦單位、系列固定的主辦存著的名字跟著會員中心的改（改名、換到別的系統底下）：不然要一張一張重新發布才會變。 */
async function sameNames(b: Base): Promise<number> {
  const names = JSON.stringify((await b.roster.units()).map((u) => [u.id, u.name]));
  const now = (col: string) => `(SELECT j.value ->> 1 FROM json_each(?1) j WHERE j.value ->> 0 = ${col})`;
  const res = await b.db.batch([
    b.db.prepare(`UPDATE course_hosts SET name = ${now("unit_id")} WHERE unit_id IS NOT NULL AND name <> ${now("unit_id")}`).bind(names),
    b.db.prepare(`UPDATE series SET host_name = ${now("host_unit_id")} WHERE host_unit_id IS NOT NULL AND host_name <> ${now("host_unit_id")}`).bind(names),
  ]);
  const n = res.reduce((a, r) => a + (r.meta?.changes ?? 0), 0);
  if (n) await commit(b, [bump(b.db, "catalog")]);
  return n ? 1 : 0;
}
/** 主辦中心從 was 換成 now 的課：原本的號碼留著轉過去，在新的中心底下重新取號碼（以前在這裡用過的拿回來）。 */
async function renumber(b: Base, was: string, now: string): Promise<void> {
  const mine = "SELECT course_id FROM course_hosts WHERE pos = 0 AND unit_id = ?1";
  await commit(b, [
    st(b.db, `UPDATE course_slugs SET moved = 1 WHERE scope_id = ?2 AND moved = 0 AND course_id IN (${mine})`, now, was),
    st(b.db, `UPDATE courses SET url_name = NULL WHERE id IN (${mine}) AND NOT EXISTS (SELECT 1 FROM course_slugs s WHERE s.scope_id = ?1 AND s.course_id = courses.id AND s.moved = 0)`, now),
    bump(b.db, "catalog", "settings", "people", "centers"),
  ]);
  const cat = await b.catalog();
  const list = cat.slugOf.has(`center:${now}`) ? fillScope(b, cat, "center", now) : [];
  if (list.length) await commit(b, [...list, bump(b.db, "catalog")]);
}
