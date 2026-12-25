/** 復原一次改變，並把算得出來的資料重做一次：名字的寫法、搜尋拆字、夫妻寫在一起的名字、公開代碼、名片版本。 */
import type { Ctx } from "../env.ts";
import { batchRows, canUndo, cardsChanged, type Undone, undo, type Who } from "../lib/changes.ts";
import { batch, event, inChunks, marks, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { codesWork } from "./codes.ts";
import { codeInput, coupleLabel } from "./couples.ts";
import { forget } from "../roster/handler.ts";
import { forgetFields } from "./fields.ts";
import { coupleWork, namesWork } from "./names.ts";
import { loadPeople } from "./person.ts";
import { forgetSettings } from "./settings.ts";

/** 自己剛剛做的，十分鐘內可以自己復原（畫面上的「復原」五秒就收起來，多留一點時間給慢的網路）。 */
const MINE_SECONDS = 600;

/** 這幾種資料變了，名字、代碼才需要重算；其他的只要告訴 App 名片換了。 */
const RENAMES = new Set(["persons", "dists", "dist_numbers"]);

export async function undoBatch(c: Ctx, id: string, who: Who, mine: boolean): Promise<Undone> {
  const list = await batchRows(c, id);
  const first = list[0] ?? fail(404, "not_found", "找不到這一次的改變");
  if (mine) {
    if (first.by_id !== who.by) return fail(403, "forbidden", "只能復原自己做的");
    if (Date.parse(first.at) < c.now.getTime() - MINE_SECONDS * 1000) return fail(409, "too_late", "過太久了，不能復原。請直接改成你要的");
  }
  if (!canUndo(first.what)) return fail(409, "no_undo", "這個動作不能復原");
  const done = await undo(c, id, who);
  const units = list.filter((x) => x.tbl === "units").map((x) => (JSON.parse(x.row_json) as { id: string }).id);
  const members = [...new Set([...done.members, ...(await matesOf(c, done.members)), ...(await inUnits(c, units))])];
  await refresh(c, members, who.app, list.some((x) => RENAMES.has(x.tbl)));
  if (list.some((x) => SHARED.has(x.tbl))) await batch(c.roster, [event(c, "unit", null, units[0] ?? "ranks")]);
  forget(c.roster);
  forgetFields(c.roster);
  forgetSettings(c.roster);
  return { ...done, members };
}
/** 大家共用的清單：退回去以後，每一款 App 記著的那一份要重拿。 */
const SHARED = new Set(["units", "unit_names", "ranks", "badges", "badge_sets"]);
/** 系統、中心改名退回去：名片上寫著它的人都要更新。 */
const inUnits = async (c: Ctx, units: string[]): Promise<string[]> =>
  (await inChunks([...new Set(units)], 45, (part) => rows<{ id: string }>(c.roster, `SELECT id FROM persons WHERE unit IN (${marks(part.length)}) UNION SELECT id FROM persons WHERE system IN (${marks(part.length)})`, ...part, ...part))).map((x) => x.id);
/** 配偶的代碼、寫在一起的名字也會變。 */
const matesOf = async (c: Ctx, ids: string[]): Promise<string[]> =>
  (await inChunks(ids, 90, (part) => rows<{ id: string }>(c.roster, `SELECT b.id FROM persons a JOIN persons b ON b.dist = a.dist AND b.id <> a.id WHERE a.id IN (${marks(part.length)})`, ...part))).map((x) => x.id);

/** names＝名字、代碼也要重算（一次最多幾十位）；不用的話只更新名片版本。 */
export async function refresh(c: Ctx, ids: string[], app: string | null, names: boolean): Promise<void> {
  if (names)
    for (let i = 0; i < ids.length; i += 20) {
      const part = ids.slice(i, i + 20);
      const found = await loadPeople(c, part);
      const people = [...found.values()].filter((x) => x.p.state !== "gone");
      // 新增的人名簿按了復原：人已經不在了，搜尋用的寫法也要拿掉
      const none = part.filter((id) => !found.has(id));
      if (none.length) await batch(c.roster, ["person_names", "person_parts", "person_codes"].map((t) => st(`DELETE FROM ${t} WHERE member_id IN (${marks(none.length)})`, ...none)));
      const work = people.flatMap((x) => [...coupleWork(x.p.id, x.mate ? coupleLabel(x.dist, x.p, x.mate) : null), ...namesWork(x.p)]);
      // 夫妻兩個人一起算一次，不要各算一次
      const groups = [...new Map(people.map((x) => [x.dist.id, people.filter((y) => y.dist.id === x.dist.id)])).values()];
      await batch(c.roster, [...work, ...(await codesWork(c, groups.map((g) => codeInput(g[0]!.numbers, g))))]);
    }
  if (ids.length) await batch(c.roster, cardsChanged(c, ids, ["member_number", "rank", "legal_name", "education_center", "spouse"], app));
}
