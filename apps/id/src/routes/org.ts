/** units/*、roles/*、ranks/*、badges/*、assist/*、helpers/*：組織、職務、獎銜與獎章、協助窗口。 */
import { isSuper } from "../../../../packages/shared/src/member.ts";
import { fail } from "../lib/errors.ts";
import { ASSIST_FIELDS, assistList, groupMerge, groupsOf, type GroupKind, groupSplit, helperList, helperSet, mustAssist, mustCover } from "../members/assist.ts";
import { badgeBorrow, badgeDrop, badgePut, badgeSetSave, rankList, rankSave } from "../members/badges.ts";
import { fieldBook } from "../members/fields.ts";
import type { Person } from "../members/person.ts";
import { mustPerson } from "../members/person.ts";
import { type Book, placeBook } from "../members/place.ts";
import { roleList, roleSet } from "../members/roles.ts";
import { savePerson } from "../members/save.ts";
import { unitAdopt, unitList, unitMerge, unitOrder, unitSave } from "../members/units.ts";
import { profileView } from "../members/view.ts";
import { isHq } from "../../../../packages/shared/src/member.ts";
import { me, type Mine, type Routes } from "../route.ts";
import { hqOnly, list, obj, self, str, superOnly, sure } from "../who.ts";

/** 協助窗口看到的：可以代改的欄位和名片。編號、電話、生日、信箱、隱藏的個人欄位都不在裡面。 */
async function assisted(c: Mine, x: Person, b: Book) {
  const p = profileView(x, b, await fieldBook(c));
  return {
    id: x.p.id, name: x.p.display, avatar: x.p.avatar, identity: x.p.identity, setup: !!x.p.setup_at, spouse: x.mate ? { id: x.mate.id, name: x.mate.display } : null,
    fields: Object.fromEntries(ASSIST_FIELDS.filter((k) => p.fields[k]).map((k) => [k, p.fields[k]])), waiting: Object.keys(x.waiting),
  };
}
const kindOf = (c: Mine): GroupKind => (["platinum", "diamond", "meeting"].includes(c.body.kind as string) ? (c.body.kind as GroupKind) : fail(422, "invalid_field", "要選上手鑽石、上手白金或會後會小組"));

export const ORG_ROUTES: Routes = {
  "units/list": me(async (c) => (hqOnly(c), unitList(c))),
  "units/save": me(async (c) => (hqOnly(c), unitSave(c, c.body, self(c)))),
  "units/order": me(async (c) => (hqOnly(c), unitOrder(c, list(c.body.ids, 500), self(c)))),
  /** 兩個中心其實是同一個：會員、職務、課程頁都跟著過去。 */
  "units/merge": me(async (c) => (superOnly(c), sure(c), unitMerge(c, c.body.from, c.body.to, self(c)))),
  /** 不在清單上的寫法 → 其實是清單上的這一個。 */
  "units/adopt": me(async (c) => (hqOnly(c), unitAdopt(c, c.body.kind, c.body.text, c.body.to, self(c)))),

  "roles/list": me(async (c) => (hqOnly(c), roleList(c))),
  "roles/set": me(async (c) => (hqOnly(c), roleSet(c, { super: isSuper(c.me) }, { member: c.body.member, role: c.body.role, unit: c.body.unit, on: c.body.on === true }, self(c)))),

  "ranks/list": me(async (c) => (hqOnly(c), rankList(c))),
  "ranks/save": me(async (c) => (superOnly(c), rankSave(c, c.body, self(c)))),
  "badges/put": me(async (c) => (superOnly(c), badgePut(c, c.url.searchParams, new Uint8Array(await c.req.arrayBuffer()), self(c)))),
  "badges/borrow": me(async (c) => (superOnly(c), badgeBorrow(c, str(c.body.set), str(c.body.rank), str(c.body.of), self(c)))),
  "badges/drop": me(async (c) => (superOnly(c), badgeDrop(c, str(c.body.set), str(c.body.rank), self(c)))),
  "badges/set": me(async (c) => (superOnly(c), badgeSetSave(c, c.body, self(c)))),

  /** 我負責哪些範圍（畫面用來決定要不要出現「協助會員」）。 */
  "assist/me": me(async (c) => ({ ...(await mustAssist(c)), fields: ASSIST_FIELDS, groups: isSuper(c.me) })),
  "assist/list": me((c) => assistList(c, c.body)),
  "assist/one": me(async (c) => {
    const { x, b } = await mustCover(c, c.body.id);
    return assisted(c, x, b);
  }),
  /** 代改：直接生效、不用審核，會員收到通知。總部以外的窗口要把必填的填齊。 */
  "assist/save": me(async (c) => {
    const { x, b } = await mustCover(c, c.body.id);
    const fields = obj(c.body.fields);
    const no = Object.keys(fields).find((k) => !ASSIST_FIELDS.includes(k));
    if (no) return fail(403, "not_editable", "這個欄位協助窗口不能改", { field: no });
    const identity = c.body.identity;
    if (identity !== undefined && identity !== "business" && identity !== "consumer") return fail(422, "invalid_field", "身分只能改成安麗事業經營者或安麗會員消費者");
    const r = await savePerson(c, x, { fields, ...(identity ? { identity } : {}) }, { mode: "assist", who: self(c), what: "person.assist", whole: !isHq(c.me) });
    return { batch: r.batch, members: r.members, ...(await assisted(c, await mustPerson(c, x.p.id), b)) };
  }),
  "assist/groups": me(async (c) => (superOnly(c), { groups: await groupsOf(c, kindOf(c)) })),
  "assist/merge": me(async (c) => (superOnly(c), groupMerge(c, kindOf(c), str(c.body.from), str(c.body.to), self(c)))),
  "assist/split": me(async (c) => (superOnly(c), groupSplit(c, kindOf(c), str(c.body.key), self(c)))),
  "helpers/list": me(async (c) => (superOnly(c), helperList(c))),
  "helpers/set": me(async (c) => (superOnly(c), helperSet(c, c.body.member, c.body.scopes, self(c)))),
};
