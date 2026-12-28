/** people/*、merge/*、dups/*、claims/*、couples/*：後台「人」。每一條先檢查誰可以做。 */
import { devices } from "../auth/session.ts";
import { link, myLogins, unlink } from "../auth/identity.ts";
import type { Provider } from "../auth/providers.ts";
import { Work } from "../lib/changes.ts";
import { fail } from "../lib/errors.ts";
import { batch, row, rows, st } from "../lib/db.ts";
import type { PersonOne } from "../../../../packages/shared/src/id-api.ts";
import { isSuper } from "../../../../packages/shared/src/member.ts";
import { appsUsed } from "../members/apps.ts";
import { assistCond } from "../members/assist.ts";
import { avatarBack, avatarSave } from "../members/avatar.ts";
import { addToBook } from "../members/book.ts";
import { bulkPick, bulkPlan, bulkSave } from "../members/bulk.ts";
import { claimDecide, claimList } from "../members/claims.ts";
import { bindWork, setCouple, unbindWork } from "../members/couples.ts";
import { couplesList } from "../members/couples-list.ts";
import { dupDecide, dupList } from "../members/dups.ts";
import { fieldBook } from "../members/fields.ts";
import { merge, mergeList, mergePlan, split } from "../members/merge.ts";
import { namesMatch } from "../members/names.ts";
import { mustPerson } from "../members/person.ts";
import { placeBook } from "../members/place.ts";
import { type Input, savePerson } from "../members/save.ts";
import { erase, leavingList, mustLeaving, purge, wasSuper } from "../members/leave.ts";
import { signOutAll, turnOff, turnOn } from "../members/state.ts";
import { type Cond, filters, inUnits, listPeople } from "../members/people-list.ts";
import { profileView } from "../members/view.ts";
import { me, type Mine, type Routes } from "../route.ts";
import { hqOnly, inScope, mustView, obj, self, str, superOnly, sure } from "../who.ts";

/** 夫妻其中一位：會員或人名簿的編號；名冊上還沒有這個人就給 { name }，順便加進人名簿。 */
async function half(c: Mine, v: unknown): Promise<Awaited<ReturnType<typeof mustPerson>>> {
  const name = str(obj(v).name, 50);
  if (!name) return mustPerson(c, v);
  const [had] = (await namesMatch(c, [name])).list;
  if (had) return had.id ? mustPerson(c, had.id) : fail(409, "same_name", `名冊上不只一位「${name}」，請用搜尋挑是哪一位`);
  const w = new Work(c, "person.add", self(c));
  const added = addToBook(w, { name });
  await w.save();
  return mustPerson(c, added);
}
const PRIVATE = ["phone", "birthday", "contact_email"];
const id = (c: Mine): string => str(c.body.id, 100);
/** 一位會員的整份資料（後台看的）。電話、生日、信箱不直接給，按「看聯絡資料」才拿，並留下紀錄。 */
async function one(c: Mine, member: string): Promise<PersonOne> {
  const s = await mustView(c);
  const [x, b, f] = await Promise.all([mustPerson(c, member), placeBook(c), fieldBook(c)]);
  if (!inScope(s, x.p.unit) && !inScope(s, x.waiting.center?.unit ?? null)) return fail(403, "forbidden", "這位會員不在你負責的中心");
  const profile = profileView(x, b, f);
  for (const k of PRIVATE) delete profile.fields[k];
  const [apps, logins, off, by, aliases] = await Promise.all([
    appsUsed(c, member), myLogins(c, member),
    row<{ why: string | null; at: string }>(c.vault, "SELECT why, at FROM suspensions WHERE member_id = ? AND ended_at IS NULL ORDER BY at DESC LIMIT 1", member),
    x.p.invited_by ? row<{ id: string; name: string }>(c.roster, "SELECT id, display AS name FROM persons WHERE id = ?", x.p.invited_by) : null,
    x.p.registered ? [] : rows<{ name: string }>(c.roster, "SELECT name FROM person_names WHERE member_id = ? AND kind = 'alias' ORDER BY name", member),
  ]);
  return { profile, nick: isSuper(c.me) && x.p.registered ? x.p.name : null, apps: apps.filter((a) => a.usedAt), logins: logins.map((l) => ({ provider: l.provider, name: l.name, linkedAt: l.linkedAt, lastAt: l.lastAt })), off, invitedBy: by, aliases: aliases.map((a) => a.name) };
}
const saved = async (c: Mine, r: { batch: string | null; members: string[] }, member: string) => ({ batch: r.batch, members: r.members, ...(await one(c, member)) });

/** 會員清單看得到誰：畫面上選的篩選，加上他負責的中心。清單和「全選這次篩選出來的」用同一份。 */
async function listed(c: Mine, q: Record<string, unknown>): Promise<Cond[]> {
  const s = await mustView(c);
  return [...(await filters(c, q)), ...(s.all ? [] : [inUnits(s.units)])];
}

export const PEOPLE_ROUTES: Routes = {
  "people/list": me(async (c) => listPeople(c, await listed(c, c.body), { after: str(c.body.after), limit: Number(c.body.limit) || 500, names: c.body.names === true })),
  /** 批次修改：全選這次篩選出來的、先看會變成怎樣（不寫進去）、一段一段存。誰可以改哪幾位和改一位時一樣。 */
  "people/bulk/pick": me(async (c) => bulkPick(c, c.body.from === "assist" ? await assistCond(c, obj(c.body.where)) : await listed(c, obj(c.body.where)))),
  "people/bulk/plan": me((c) => bulkPlan(c, c.body)),
  "people/bulk/save": me((c) => bulkSave(c, c.body)),
  "people/one": me((c) => one(c, id(c))),
  /** 看聯絡資料：每看一次留一筆紀錄（只有內部查得到）。 */
  "people/private": me(async (c) => {
    hqOnly(c);
    const x = await mustPerson(c, id(c), { secret: true });
    await batch(c.vault, [st("INSERT INTO access_log (member_id, by_id, app, what, why, at) VALUES (?, ?, ?, 'contact', ?, ?)", x.p.id, c.me.id, c.app.id, str(c.body.why, 100) || null, c.at)]);
    const logins = await myLogins(c, x.p.id);
    return { phone: x.secret.get("phone") ?? null, birthday: x.secret.get("birthday") ?? null, email: x.secret.get("contact_email") ?? null, logins: logins.map((l) => ({ provider: l.provider, name: l.name, email: l.email })) };
  }),
  /** 用過哪些裝置：只有超級管理員。 */
  "people/devices": me(async (c) => (superOnly(c), { devices: (await devices(c, { ...c.me.login, member_id: id(c), id: "" })).map(({ current: _current, ...d }) => d) })),
  /** 後台直接改：不用審核，會員收到通知。 */
  "people/save": me(async (c) => {
    hqOnly(c);
    const fields = obj(c.body.fields);
    const no = Object.keys(fields).find((k) => PRIVATE.includes(k) || k === "locale");
    if (no) return fail(403, "forbidden", "電話、生日、信箱、介面語言只有本人可以改");
    const v: Input = { fields, shown: obj(c.body.shown), ...pickKeys(c.body, ["identity", "numbers", "numberUnknown", "couple", "short", "indexable"]) };
    return saved(c, await savePerson(c, id(c), v, { mode: "staff", who: self(c), what: "person.save" }), id(c));
  }),
  "people/avatar": me(async (c) => {
    hqOnly(c);
    const member = c.url.searchParams.get("id") ?? id(c);
    const x = await mustPerson(c, member);
    const image = (c.req.headers.get("content-type") ?? "").startsWith("image/");
    return saved(c, image ? await avatarSave(c, x, new Uint8Array(await c.req.arrayBuffer()), self(c), "person.save") : await avatarBack(c, x, c.body.use === "login" ? "login" : "none", self(c), "person.save"), member);
  }),
  "people/off": me(async (c) => (hqOnly(c), notAbove(c, await mustPerson(c, id(c))), turnOff(c, id(c), str(c.body.why, 200) || null, self(c)))),
  "people/on": me(async (c) => (hqOnly(c), turnOn(c, id(c), self(c)))),
  "people/signout": me(async (c) => (hqOnly(c), notAbove(c, await mustPerson(c, id(c))), signOutAll(c, id(c), self(c)))),
  /** 刪除：畫面要先請他打 ok。他回來會全部恢復（職務除外）；有設天數的，過了才永久清除。 */
  "people/delete": me(async (c) => (hqOnly(c), sure(c), notAbove(c, await mustPerson(c, id(c))), erase(c, id(c), self(c)))),
  /** 刪除了、還沒永久清除的人。 */
  "people/leaving": me(async (c) => (hqOnly(c), { list: await leavingList(c) })),
  /** 不等期限，馬上永久清除：畫面要先請他打 ok。 */
  "people/purge": me(async (c) => {
    hqOnly(c);
    sure(c);
    if (await wasSuper(c, id(c))) superOnly(c);
    await mustLeaving(c, id(c));
    await purge(c, id(c), self(c));
    return { list: await leavingList(c) };
  }),
  "people/unlink": me(async (c) => (superOnly(c), await unlink(c, id(c), str(c.body.provider) as Provider, c.me.id), one(c, id(c)))),

  "couples/list": me(async (c) => (hqOnly(c), couplesList(c, { recent: c.body.recent === true, text: str(c.body.text) }))),
  "couples/bind": me(async (c) => {
    hqOnly(c);
    const [a, b] = [await half(c, c.body.a), await half(c, c.body.b)];
    const w = new Work(c, "couple.bind", self(c));
    const book = await placeBook(c);
    await bindWork(w, book, a, b, "staff", { first: str(c.body.first) || a.p.id });
    if (c.body.mode === "separate" || c.body.label) await setCouple(w, book, a, b, { mode: c.body.mode, label: c.body.label });
    return w.save();
  }),
  "couples/end": me(async (c) => {
    hqOnly(c);
    const a = await mustPerson(c, c.body.id);
    const b = a.mate ? await mustPerson(c, a.mate.id) : fail(409, "not_coupled", "沒有綁定夫妻");
    const w = new Work(c, "couple.unbind", self(c));
    await unbindWork(w, a, b);
    return w.save();
  }),
  "couples/set": me(async (c) => {
    hqOnly(c);
    const a = await mustPerson(c, c.body.id);
    const b = a.mate ? await mustPerson(c, a.mate.id) : fail(409, "not_coupled", "沒有綁定夫妻");
    const w = new Work(c, "couple.set", self(c));
    await setCouple(w, await placeBook(c), a, b, { mode: c.body.mode, first: c.body.first, label: c.body.label, one: c.body.one });
    return w.save();
  }),

  "merge/plan": me(async (c) => (superOnly(c), mergePlan(c, str(c.body.a), str(c.body.b), str(c.body.keep) || null, c.me.id))),
  "merge/do": me(async (c) => (superOnly(c), sure(c), merge(c, str(c.body.kept), str(c.body.dropped), obj(c.body.picks), self(c)))),
  "merge/list": me(async (c) => (superOnly(c), { list: await mergeList(c) })),
  "merge/undo": me(async (c) => (superOnly(c), split(c, str(c.body.id), self(c)))),
  /** 像同一個人的兩個帳號：系統只列出來，由杜杜龍決定。 */
  "dups/list": me(async (c) => (superOnly(c), { list: await dupList(c) })),
  "dups/different": me(async (c) => (superOnly(c), dupDecide(c, str(c.body.a), str(c.body.b), self(c)))),
  /** 請人幫我接回來。 */
  "claims/list": me(async (c) => (superOnly(c), { list: await claimList(c) })),
  "claims/decide": me(async (c) => (superOnly(c), claimDecide(c, id(c), str(c.body.member) || null, self(c), link))),
};
const pickKeys = (b: Record<string, unknown>, keys: string[]): Record<string, unknown> => Object.fromEntries(keys.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]));
/** 祕書不能停用、刪除超級管理員。 */
const notAbove = (c: Mine, x: { roles: { role: string }[] }): void => void (!isSuper(c.me) && x.roles.some((r) => r.role === "super_admin") && fail(403, "forbidden", "只有超級管理員可以這樣做"));
