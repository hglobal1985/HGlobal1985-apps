/** 復原一次改變，並把算得出來的資料重做一次：名字的寫法、搜尋拆字、夫妻寫在一起的名字、公開代碼、名片版本。 */
import type { Ctx } from "../env.ts";
import { batchRows, canUndo, cardsChanged, type Undone, undo, type Who } from "../lib/changes.ts";
import { batch, event, inChunks, marks, rows, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { BOSS } from "../lib/what.ts";
import { codesWork } from "./codes.ts";
import { codeInput, coupleLabel } from "./couples.ts";
import { forget } from "../roster/handler.ts";
import { forgetFields } from "./fields.ts";
import { coupleWork, namesWork } from "./names.ts";
import { loadPeople } from "./person.ts";
import { forgetSettings } from "./settings.ts";
import { keepOneSuper } from "./state.ts";

/** 自己剛剛做的，十分鐘內可以自己復原（畫面上的「復原」五秒就收起來，多留一點時間給慢的網路）。 */
const MINE_SECONDS = 600;

/** 這幾種資料變了，名字、代碼才需要重算；其他的只要告訴 App 名片換了。 */
const RENAMES = new Set(["persons", "dists", "dist_numbers"]);

type Rowed = { what: string; by_id: string | null; tbl: string; row_json: string };
/** 這一筆動到的是總部哪一種職務。 */
const hqRole = (x: Rowed): string | null => (x.tbl === "roles" && /"(super_admin|secretary)"/.exec(x.row_json)?.[1]) || null;
/** 後台「操作紀錄」的復原，誰可以按：原本只有超級管理員能做的，復原也一樣；總部祕書還可以復原自己做的。 */
export const mayUndo = (me: { id: string | null; boss: boolean }, list: readonly Rowed[]): boolean => me.boss || !list.some((x) => hqRole(x) || (BOSS.test(x.what) && x.by_id !== me.id));

/** 一次改很多位的：每一位可以單獨看、單獨退回。 */
export const EACH = "person.bulk";
/** 批次修改：名字沒有變，只有換了身分的公開代碼才要重算（幾百位一起退時差很多）。 */
const renames = (x: Rowed & { old_json: string | null }): boolean => (x.what === EACH ? x.tbl === "persons" && !!x.old_json?.includes('"identity"') : RENAMES.has(x.tbl));

/**
 * office＝在「操作紀錄」按的（boss 是不是超級管理員；confirm 確認是本人）；null＝剛剛自己做的那一次。
 * member＝只退這一位的：只有批次修改可以，其他的動作一定整批退。
 */
export async function undoBatch(c: Ctx, id: string, who: Who, office: { boss: boolean; confirm: () => void } | null, member = ""): Promise<Undone> {
  const list = await batchRows(c, id);
  const first = list[0] ?? fail(404, "not_found", "找不到這一次的改變");
  if (!office) {
    if (first.by_id !== who.by) return fail(403, "forbidden", "只能復原自己做的");
    if (Date.parse(first.at) < c.now.getTime() - MINE_SECONDS * 1000) return fail(409, "too_late", "過太久了，不能復原。請直接改成你要的");
  } else if (!mayUndo({ id: who.by, boss: office.boss }, list)) return fail(403, "forbidden", "這個動作只有超級管理員可以復原");
  if (!canUndo(first.what)) return fail(409, "no_undo", "這個動作不能復原");
  // 開關 App 平常要先確認是本人，隔一陣子再復原也一樣
  if (first.what === "app.state") office?.confirm();
  // 復原「指派超級管理員」＝拿掉他：至少要留一位
  for (const x of list) if (hqRole(x) === "super_admin" && !x.old_json) await keepOneSuper(c, x.member_id ?? "");
  const done = await undo(c, id, who, member && first.what === EACH ? member : null);
  const units = list.filter((x) => x.tbl === "units").map((x) => (JSON.parse(x.row_json) as { id: string }).id);
  const members = [...new Set([...done.members, ...(await matesOf(c, done.members)), ...(await inUnits(c, units))])];
  await refresh(c, members, who.app, list.some(renames));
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
