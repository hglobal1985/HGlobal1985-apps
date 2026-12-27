/** me/*：本人看自己的資料、改自己的資料。 */
import type { Row } from "../lib/changes.ts";
import { Work } from "../lib/changes.ts";
import { batch, st } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { appsUsed } from "../members/apps.ts";
import { avatarBack, avatarSave } from "../members/avatar.ts";
import { setCouple, unbindWork } from "../members/couples.ts";
import { exportHtml } from "../members/export.ts";
import { fieldBook } from "../members/fields.ts";
import { endCard, invited, invitees, makeCard, myCards } from "../members/invite.ts";
import { randomMotto } from "../members/mottos.ts";
import { loadPerson, mustPerson } from "../members/person.ts";
import { placeBook } from "../members/place.ts";
import { type Input, savePerson } from "../members/save.ts";
import { linksOf, platformIcon, platformsOf, saveLinkIcon, saveLinks } from "../members/social.ts";
import { erase } from "../members/leave.ts";
import { settingsOf } from "../members/settings.ts";
import { undoBatch } from "../members/undo.ts";
import { refuse } from "../members/uplines.ts";
import { profileView } from "../members/view.ts";
import { warmUp } from "../roster/handler.ts";
import { badgeSets } from "../roster/ladder.ts";
import { me, type Mine, type Routes } from "../route.ts";
import { obj, self, sure } from "../who.ts";

/** 現在的整份資料；改完也回這一份，畫面照伺服器的為準。 */
export async function myProfile(c: Mine) {
  const [x, b, f] = await Promise.all([mustPerson(c, c.me.id, { secret: true }), placeBook(c), fieldBook(c)]);
  return profileView(x, b, f);
}
const saved = async (c: Mine, r: { batch: string | null; members: string[] }) => ({ batch: r.batch, members: r.members, profile: await myProfile(c) });
const save = async (c: Mine, v: Input, what: "me.save" | "me.setup" | "me.identity" | "me.numbers" | "me.shown", whole = false) => saved(c, await savePerson(c, c.me.id, v, { mode: "self", who: self(c), what, whole }));

export const ME_ROUTES: Routes = {
  "me/profile": me(async (c) => ({ profile: await myProfile(c) })),
  /** 第一次的資料：填齊才算完成，並記下看過哪一版的個資說明。 */
  "me/setup": me(async (c) => {
    const b = c.body;
    const r = await save(c, { identity: b.identity, fields: obj(b.fields), numbers: b.numbers, numberUnknown: b.numberUnknown, couple: b.couple }, "me.setup", true);
    if (typeof b.notice === "string" && b.notice) await seen(c, b.notice);
    return r;
  }),
  "me/save": me((c) => {
    const { identity } = c.body;
    const v: Input = { fields: obj(c.body.fields), shown: obj(c.body.shown) as Record<string, unknown>, ...(identity !== undefined ? { identity } : {}), ...(c.body.short !== undefined ? { short: c.body.short } : {}), ...(c.body.indexable !== undefined ? { indexable: c.body.indexable } : {}) };
    // 換身分：新的身分要用到的欄位要一起填好
    return save(c, v, identity !== undefined ? "me.identity" : "me.save", identity !== undefined);
  }),
  "me/shown": me((c) => save(c, { shown: obj(c.body.shown) }, "me.shown")),
  "me/numbers": me((c) => save(c, { numbers: c.body.numbers, numberUnknown: c.body.unknown, couple: c.body.couple }, "me.numbers")),
  /** 夫妻：解除、共用獎銜或各自維持、誰排前面、寫在一起的簡稱、誰是 -1。 */
  "me/couple": me(async (c) => {
    const x = await mustPerson(c, c.me.id);
    const mate = x.mate ? await mustPerson(c, x.mate.id) : fail(409, "not_coupled", "沒有綁定夫妻");
    const w = new Work(c, c.body.end === true ? "me.uncouple" : "me.couple.set", self(c));
    if (c.body.end === true) await unbindWork(w, x, mate);
    else await setCouple(w, await placeBook(c), x, mate, { mode: c.body.mode, first: c.body.first, label: c.body.label, one: c.body.one });
    return saved(c, await w.save());
  }),
  /** 復原自己剛剛做的那一次（五秒內可以按；改別人的資料、審核也一樣）。 */
  "me/undo": me(async (c) => {
    const r = await undoBatch(c, String(c.body.batch ?? ""), self(c), null);
    return { back: r.back, kept: r.kept, members: r.members, profile: await myProfile(c) };
  }),
  /** 把填我當上手、但不是我團隊的人拿掉。 */
  "me/not-mine": me(async (c) => {
    const w = new Work(c, "me.team.refuse", self(c));
    const x = await mustPerson(c, c.me.id);
    await refuse(w, x.p, String(c.body.member ?? ""));
    return w.save();
  }),
  /** 換頭像：直接把圖送上來（不是 JSON）；{ use: "login" } 用登入帶來的、{ use: "none" } 拿掉。 */
  "me/avatar": me(async (c) => {
    const type = c.req.headers.get("content-type") ?? "";
    const x = await mustPerson(c, c.me.id);
    return saved(c, type.startsWith("image/") ? await avatarSave(c, x, new Uint8Array(await c.req.arrayBuffer()), self(c), "me.avatar") : await avatarBack(c, x, c.body.use === "login" ? "login" : "none", self(c), "me.avatar"));
  }),
  "me/badge": me(async (c) => {
    const set = typeof c.body.set === "string" ? c.body.set : null;
    if (set && !(await c.roster.prepare("SELECT 1 FROM badge_sets WHERE id = ?").bind(set).first())) return fail(404, "not_found", "沒有這一種獎章");
    const x = await mustPerson(c, c.me.id);
    const w = new Work(c, "me.save", self(c));
    if (w.set(x.p.id, "persons", { id: x.p.id }, x.p as unknown as Row, { badge_set: set })) w.touch(x.p.id, "badge_set");
    return saved(c, await w.save());
  }),
  /** 每一套獎章長什麼樣子：挑樣式的畫面，和自己挑過的人換圖用。 */
  "badges/sets": me(async (c) => ({ sets: badgeSets(c.issuer, (await warmUp(c.roster)).ladder) })),
  /** 刪除帳號那一頁要寫的：幾天內回來可以恢復（0＝只能立刻永久刪除）。 */
  "me/leave": me(async (c) => ({ days: (await settingsOf(c)).keep_days })),
  /** 刪除自己的帳號：馬上生效，畫面要先請他打 ok。now＝他選了「立刻永久刪除」。 */
  "me/delete": me(async (c) => (sure(c), erase(c, c.me.id, self(c), { now: c.body.now === true }))),
  "me/motto": me(async (c) => ({ motto: randomMotto(typeof c.body.now === "string" ? c.body.now : null) })),
  "me/apps": me(async (c) => ({ apps: await appsUsed(c, c.me.id) })),
  "me/notice": me(async (c) => (await seen(c, String(c.body.ver ?? "")), { ok: true })),
  "me/export": me(async (c) => exportHtml(c, c.me.id, c.me.login)),
  /** 社群連結：整份存，順序就是送來的順序。 */
  "me/links": me(async (c) => {
    const [links, platforms] = await Promise.all([linksOf(c, c.me.id), platformsOf(c)]);
    return { links, platforms: platforms.filter((p) => p.active).map((p) => ({ key: p.key, name: p.name, icon: platformIcon(c, p), custom: p.custom === 1 })), max: 30 };
  }),
  "me/links/save": me(async (c) => ({ ...(await saveLinks(c, c.me.id, c.body.links, self(c))), links: await linksOf(c, c.me.id) })),
  /** 自己取名字的連結換小圖示：網址帶 ?id=連結編號，直接把圖送上來；空的＝拿掉。 */
  "me/links/icon": me(async (c) => ({ ...(await saveLinkIcon(c, c.me.id, c.url.searchParams.get("id") ?? "", new Uint8Array(await c.req.arrayBuffer()), self(c))), links: await linksOf(c, c.me.id) })),
  /** 邀請卡：先幫朋友填好名字、中心、獎銜（一樣要有人按過才算）。 */
  "me/cards": me(async (c) => ({ cards: await myCards(c, c.me.id) })),
  "me/cards/make": me(async (c) => ({ card: await makeCard(c, c.me.id, c.body), cards: await myCards(c, c.me.id) })),
  "me/cards/end": me(async (c) => (await endCard(c, c.me.id, c.body.id), { cards: await myCards(c, c.me.id) })),
  /** 從邀請網址來的：記下是誰邀請的，回可以先幫他填好的欄位。 */
  "me/invitees": me((c) => invitees(c, c.me.id)),
  "me/invited": me(async (c) => invited(c, (await loadPerson(c, c.me.id))!, { code: c.body.code, card: c.body.card }, c.app.id)),
};
/** 看過哪一版的個資說明：名冊記最新的一版，保險箱留每一次的紀錄。 */
async function seen(c: Mine, ver: string): Promise<void> {
  if (!/^[\w.-]{1,40}$/.test(ver)) return;
  await batch(c.vault, [st("INSERT INTO consents (id, member_id, doc, ver, what, at, app) SELECT ?, ?, 'privacy', ?, 'seen', ?, ? WHERE NOT EXISTS (SELECT 1 FROM consents WHERE member_id = ? AND doc = 'privacy' AND ver = ?)", `${c.me.id}-${ver}-${c.now.getTime()}`, c.me.id, ver, c.at, c.app.id, c.me.id, ver)]);
  await batch(c.roster, [st("UPDATE persons SET notice_ver = ? WHERE id = ?", ver, c.me.id)]);
}
