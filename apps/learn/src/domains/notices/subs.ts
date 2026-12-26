/**
 * 訂閱通知雙方：全站每一種訂閱（會員頻道、中心、系列、課程、檔案下載的品牌）按下去都叫 announceFollow，不要各自另寫。
 * - 按訂閱的人：「你訂閱了…」（手機不響，自己剛按的）。
 * - 被訂閱的一方：「有新的訂閱者」，同一個對象一天併成一則，內容把名字接起來。
 *   頻道＝主人；中心＝會長，沒有會長＝小編，都沒有＝總部；系列、課程＝建立的人，查不到＝總部；品牌＝總部。
 * - 同一個人對同一個對象只通知一次（取消再訂閱不重發）；自己訂自己、訂自己負責的，不發「有新的訂閱者」。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { notify } from "../../kernel/notify.ts";
import { holders, hqMembers, unitById } from "../../kernel/org.ts";
import { twDay } from "../../shared.ts";
import { allTags } from "../depot/tags.ts";

/** tag＝課程檔案下載的分類標籤（編號）；品牌標籤用 brand，和品牌頁是同一個訂閱。 */
export type FollowKind = "channel" | "center" | "series" | "course" | "brand" | "tag";
type Plan = { mine: string; more: string; link: string; theirs: string; theirLink?: string; to: string[] };

async function planOf(c: Ctx, kind: FollowKind, id: string): Promise<Plan | null> {
  const cat = await c.catalog();
  const orHq = async (list: string[]) => (list.length ? list : hqMembers(c));
  if (kind === "channel") {
    const card = await c.roster.card(id);
    if (!card) return null;
    return { mine: `你訂閱了「${card.name}」的頻道`, more: "這個頻道有新內容時，會在這裡通知你。", link: `/channel/${card.code ?? id}`, theirs: "你的頻道有新的訂閱者", theirLink: "/me/space?subs=1", to: [id] };
  }
  if (kind === "center") {
    const u = await unitById(c, id);
    if (!u?.active) return null;
    const heads = await holders(c, ["president"], id);
    const to = heads.length ? heads : await orHq(cat.editors.filter((e) => e.unit === id).map((e) => e.member));
    return { mine: `你訂閱了「${u.name}」`, more: "這個中心有新課程或新課表時，會在這裡通知你。", link: `/${cat.slugOf.get(`center:${id}`) ?? `center/${id}`}`, theirs: `「${u.name}」有新的訂閱者`, to };
  }
  if (kind === "series") {
    const s = cat.series.get(id);
    if (!s) return null;
    return { mine: `你訂閱了系列「${s.title}」`, more: "這個系列有新課程或新內容時，會在這裡通知你。", link: `/${s.slug ?? `series/${id}`}`, theirs: `系列「${s.title}」有新的訂閱者`, to: await orHq(s.courses.map((x) => x.by).filter(Boolean)) };
  }
  if (kind === "course") {
    const x = cat.courses.get(id);
    if (!x) return null;
    const what = `${x.kind === "list" ? "教材清單" : "課程"}「${x.title.replace(/\s+/g, " ").trim()}」`;
    return { mine: `你訂閱了${what}`, more: "有新章節或新教材時，會在這裡通知你。", link: x.path, theirs: `${what}有新的訂閱者`, to: await orHq(x.by ? [x.by] : []) };
  }
  if (kind === "tag") {
    const t = (await allTags(c)).at(Number(id));
    return t ? { mine: `你訂閱了檔案下載的「${t.name}」`, more: "有新素材時，會在這裡通知你。", link: t.path, theirs: `檔案下載「${t.name}」有新的訂閱者`, to: await hqMembers(c) } : null;
  }
  const b = cat.brands.get(id);
  if (!b) return null;
  return { mine: `你訂閱了檔案下載的「${b.name}」`, more: "有新素材時，會在這裡通知你。", link: `/files?brand=${encodeURIComponent(id)}`, theirs: `檔案下載「${b.name}」有新的訂閱者`, to: await hqMembers(c) };
}
/** 剛按下訂閱（不是取消）時呼叫，放在 c.after 裡：通知發不出去不影響訂閱本身。 */
export async function announceFollow(c: Ctx, kind: FollowKind, id: string): Promise<void> {
  const me = c.me.id;
  if (kind === "channel" && id === me) return;
  const p = await planOf(c, kind, id);
  if (!p) return;
  if (!(await notify(c, { type: "sub_ok", to: me, group: `sub-ok:${kind}:${id}`, once: true, title: p.mine, body: p.more, link: p.link }))) return; // 以前訂閱過，雙方都通知過了
  await notify(c, { type: "sub_new", to: p.to.filter((x) => x !== me), group: `sub-new:${kind}:${id}:${twDay()}`, add: true, title: p.theirs, body: c.me.name, link: p.theirLink ?? p.link });
}
