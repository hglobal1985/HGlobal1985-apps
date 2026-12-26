/** 個人頁：資訊卡、聊天／訂閱／Line 儲存櫃三顆按鈕的狀態、他的分享。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { type Faces, facesFor, facesOf } from "../../kernel/faces.ts";
import { notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type Card, type FacePic, type LessonRow, MEMBER_CODE, type PersonPage, type Pic } from "../../shared.ts";
import { type CourseGate, type Lesson, type Person, lessonRow, pubUrl } from "../catalog/index.ts";
import { seenCount } from "../locker/count.ts";
import { isPublic } from "../media/keys.ts";
import { followOf } from "../social/follow.ts";
import { mayPhoto } from "./photos.ts";
import { saidBy } from "./said.ts";
import { allOf, pathOf, rosterId, saysOf } from "./who.ts";

/** 名冊沒有這個人：照教材上寫的組一張名片。 */
const stranger = (p: Person): Card => ({
  id: p.id, code: null, name: p.name, avatar: null, kind: "outsider", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null,
  registered: false, state: "ok", ver: 0,
});

const PAGE = 24;
/** 從上一頁最後一筆的下一筆開始。 */
function pageOf(g: CourseGate, list: readonly Lesson[], after: string): { items: LessonRow[]; next: string | null } {
  const from = after ? list.findIndex((l) => l.id === after) + 1 : 0;
  const part = after && !from ? [] : list.slice(from, from + PAGE);
  return { items: part.map((l) => lessonRow(g, l, l.course, g.lesson(l, true))), next: part.length && from + PAGE < list.length ? part.at(-1)!.id : null };
}
/** GET /people/:id（人物編號、會員編號、TW 開頭的代碼都可以）；?after= 只給後面的教材。 */
export async function personPage(c: Ctx): Promise<PersonPage | { items: LessonRow[]; next: string | null }> {
  const key = c.params["id"]!;
  const id = MEMBER_CODE.test(key) ? ((await c.roster.byCode(key)).members[0] ?? notFound("這一位")) : key;
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const who = allOf(cat, id);
  const list = saidBy(g, who);
  const after = c.q("after");
  if (after) return pageOf(g, list, after);
  const person = who[0] ?? null;
  const got = await c.roster.card(person ? rosterId(person) : id);
  // 停用的帳號：沒有上過台就當作沒有這一頁；上過台的照教材上寫的顯示。
  const card = got?.state === "ok" ? got : null;
  if (!person && !card) return notFound("這一位");
  const me = c.viewer;
  const joined = !!card?.registered;
  const [faces, wholes, ranks, follow, cloud, reach] = await Promise.all([
    facesOf(c), wholesOf(c, who), ranksOf(c),
    joined ? followOf(c, me?.id ?? null, "channel", card.id).then((x) => x.follow) : { on: false, n: 0 },
    joined ? seenCount(c, card.id) : { n: 0, why: "他還沒有加入行動大學" },
    c.reach(),
  ]);
  const all = pics(faces, wholes, card, person);
  return {
    who: { ...(card ?? stranger(person!)), ...saysOf(card, person, ranks), avatar: all[0]?.url ?? null },
    person: person?.id ?? null, joined, me: joined && me?.id === card.id, faces: all, photos: !!person && mayPhoto(who, me?.id, reach.any), follow, cloud, total: list.length,
    path: pathOf(card, person),
    ...pageOf(g, list, ""),
  };
}
/** 裁切過的照片 → 原來的整張（點頭像放大看用）。 */
async function wholesOf(c: Ctx, who: readonly Person[]): Promise<Map<string, string>> {
  if (!who.length) return new Map();
  const list = await rows<{ cover_key: string; art_ver: number; orig_key: string }>(
    c.db, "SELECT cover_key, art_ver, orig_key FROM person_photos WHERE person_id IN (SELECT value FROM json_each(?)) AND orig_key IS NOT NULL", JSON.stringify(who.map((p) => p.id)),
  );
  return new Map(list.filter((r) => isPublic(r.orig_key)).map((r) => [pubUrl(r.cover_key, r.art_ver), pubUrl(r.orig_key, r.art_ver)]));
}
const pics = (f: Faces, wholes: ReadonlyMap<string, string>, card: Card | null, p: Person | null): FacePic[] => facesFor(f, card, p?.id).map((url) => ({ url, big: wholes.get(url) ?? url }));

/** 分享到 LINE、臉書時的卡片圖：他的第一張大頭照。 */
export async function facePic(c: Ctx, card: Card | null, p: Person | null): Promise<Pic | null> {
  const [url] = facesFor(await facesOf(c), card, p?.id);
  return url ? { src: url } : null;
}
