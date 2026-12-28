/** 個人頁：資訊卡、聊天／訂閱／Line 儲存櫃三顆按鈕的狀態、他的分享。 */
import { canResize, sized } from "../../../../../packages/kit/src/ui/media-url.ts";
import type { CardHook } from "../../kernel/at.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { type Faces, facesFor, facesOf } from "../../kernel/faces.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { ranksOf } from "../../kernel/org.ts";
import { type Card, type FacePic, type LessonRow, MEMBER_CODE, type PersonPage } from "../../shared.ts";
import { type CourseGate, type Lesson, type Person, lessonRow, pubUrl } from "../catalog/index.ts";
import { learnedOf } from "../home/data.ts";
import { seenCount } from "../locker/count.ts";
import { isPublic } from "../media/keys.ts";
import { followOf } from "../social/follow.ts";
import { ROBOT } from "../stats/track.ts";
import { mayPhoto } from "./photos.ts";
import { saidBy } from "./said.ts";
import { allOf, openCard, pathOf, rosterId, saysOf } from "./who.ts";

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
/** GET /people/:id（人物編號、會員編號、TW 開頭的代碼都可以）；?from=、?after= 只給那一筆後面的教材。 */
export async function personPage(c: Ctx): Promise<PersonPage | { items: LessonRow[]; next: string | null }> {
  const key = c.params["id"]!;
  const id = MEMBER_CODE.test(key) ? ((await c.roster.byCode(key)).members[0] ?? notFound("這一位")) : key;
  const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
  const who = allOf(cat, id);
  const list = saidBy(g, who);
  const after = c.q("after") ?? c.q("from");
  if (after) return pageOf(g, list, after);
  const person = who[0] ?? null;
  const got = await c.roster.card(person ? rosterId(person) : id);
  // 停用的帳號：沒有上過台就當作沒有這一頁；上過台的照教材上寫的顯示。
  const card = got?.state === "ok" ? got : null;
  if (!person && got?.state === "gone") return fail(410, "gone", "這位會員已經刪除帳號");
  if (!person && !card) return notFound("這一位");
  const me = c.viewer;
  const joined = !!card?.registered;
  const [faces, wholes, ranks, follow, cloud, reach, learn] = await Promise.all([
    facesOf(c), wholesOf(c, who), ranksOf(c),
    joined ? followOf(c, me?.id ?? null, "channel", card.id).then((x) => x.follow) : { on: false, n: 0 },
    joined ? seenCount(c, card.id) : { n: 0, why: "他還沒有加入行動大學" },
    c.reach(),
    // 數字一時拿不到，個人頁照樣打得開。
    joined ? learnedOf(c, card.id).catch(() => null) : null,
  ]);
  const all = pics(faces, wholes, card, person);
  return {
    who: { ...(card ? openCard(card) : stranger(person!)), ...saysOf(card, person, ranks), avatar: all[0]?.url ?? null },
    person: person?.id ?? null, joined, me: joined && me?.id === card.id, faces: all, photos: !!person && mayPhoto(who, me?.id, reach), follow, cloud, learn, total: list.length,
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

/** 分享卡片、瀏覽器標題：名字和獎銜，圖是他的人物照（登入帳號帶來的照片不放進卡片）。 */
export const personCard: CardHook = async (c, { at }) => {
  if (at?.kind !== "person") return null;
  const person = allOf(await c.catalog(), at.id)[0] ?? null;
  const got = await c.roster.card(person ? rosterId(person) : at.id).catch(() => null);
  const card = got?.state === "ok" ? got : null;
  if (!person && !card) return null;
  const [faces, ranks, index] = await Promise.all([facesOf(c), ranksOf(c).catch(() => []), openToSearch(c, card)]);
  const { name, rankName } = saysOf(card, person, ranks);
  const url = facesFor(faces, card, person?.id)[0];
  return { name: [name, rankName].filter(Boolean).join(" "), image: url && canResize(url) ? `${url}&og=1` : null, first: url ? sized(url, 160) : null, index };
};
/** 本人在「帳號與登入」打開了才讓搜尋引擎收錄。只有搜尋引擎來的時候才問會員中心，一般人打開不用多等。 */
async function openToSearch(c: Ctx, card: Card | null): Promise<boolean> {
  if (!card?.registered || !ROBOT.test(c.req.headers.get("user-agent") ?? "")) return false;
  return c.id.call<{ indexable?: boolean }>("card/page", { id: card.id }).then((x) => x.indexable === true, () => false);
}
