/** 一份清單的頁面：主人和朋友看到同一頁；點閱、分享、複製成自己的；網址和預覽卡。 */
import type { AtHook, CardHook } from "../../kernel/at.ts";
import { awayOf } from "../../kernel/away.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound, sha256 } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { type ListHead, type ListPage, NOWHERE, clickSource, twDay } from "../../shared.ts";
import { openCard } from "../people/who.ts";
import { track } from "../achieve/uses.ts";
import { ogImage } from "../share/cards.ts";
import { COUNTED, type Counted, type ItemRow, backdrops, drawCover, headOf, headsOf, itemsOf, quotaOf, setOf } from "./data.ts";
import { newList } from "./mine.ts";

const whole = async (c: Ctx): Promise<{ r: Counted; items: ItemRow[] }> => {
  const [[r], items] = await many<[Counted, ItemRow]>(c.db, st(c.db, `${COUNTED} WHERE l.id = ?`, c.params.id!), st(c.db, "SELECT * FROM list_items WHERE list_id = ? ORDER BY pos, at DESC", c.params.id!));
  if (!r || (await awayOf(c)).has(r.member_id)) return notFound("這份清單");
  return { r, items };
};
/** GET /lists/:id：誰都可以看（清單一律公開）。 */
export async function listPage(c: Ctx): Promise<ListPage> {
  const { r, items } = await whole(c);
  const mine = r.member_id === c.viewer?.id;
  const [by, shown, bgs] = await Promise.all([mine ? c.viewer : c.roster.card(r.member_id).catch(() => null), itemsOf(c, items), backdrops(c)]);
  return { list: headOf(r, by?.code ?? null, drawCover(setOf(r), r.title, bgs, shown)), mine, by: r.show_card && by ? openCard(by) : null, showCard: r.show_card === 1, set: mine ? setOf(r) : null, items: shown };
}
/** POST /lists/:id/hit { ref?, item? }：點閱；主人自己看不算。item＝點開了裡面的哪一個。 */
export async function hitList(c: Ctx) {
  const b = await c.body<{ ref?: unknown; item?: unknown }>();
  const r = await row<{ member_id: string }>(c.db, "SELECT member_id FROM lists WHERE id = ?", c.params.id!);
  if (!r) return notFound("這份清單");
  if (r.member_id === c.real?.id) return { ok: true };
  if (typeof b.item === "string") {
    await run(c.db, "UPDATE list_items SET clicks = clicks + 1 WHERE id = ? AND list_id = ?", b.item, c.params.id!);
    return { ok: true };
  }
  const source = clickSource(typeof b.ref === "string" ? b.ref.slice(0, 300) : "", c.req.headers.get("user-agent") ?? "");
  const who = await sha256(`${c.params.id}:${c.who ?? c.req.headers.get("user-agent") ?? ""}`);
  await write(c.db, [
    // 先記人、再加人數：同一個人第二次來，前一句沒有寫進去，人數就不會加。
    st(c.db, "INSERT OR IGNORE INTO list_visitors (list_id, visitor) VALUES (?, ?)", c.params.id!, who.slice(0, 22)),
    st(c.db, "UPDATE lists SET clicks = clicks + 1, people = MAX(people, (SELECT COUNT(*) FROM list_visitors WHERE list_id = ?1)) WHERE id = ?1", c.params.id!),
    st(c.db, "INSERT INTO list_days (list_id, day, source, n) VALUES (?, ?, ?, 1) ON CONFLICT(list_id, day, source) DO UPDATE SET n = n + 1", c.params.id!, twDay(c.ms), source),
  ]);
  return { ok: true };
}
/** POST /lists/:id/share：主人按了分享。還沒填會員編號就先請他填，網址裡要用。 */
export async function shareList(c: Ctx): Promise<{ path: string }> {
  const [r] = await rows<{ slug: string }>(c.db, "SELECT slug FROM lists WHERE id = ? AND member_id = ?", c.params.id!, c.me.id);
  if (!r) return notFound("這份清單");
  if (!c.me.code) return fail(409, "need_code", "分享前請先填你的會員編號，網址裡會用到");
  await run(c.db, "UPDATE lists SET shares = shares + 1 WHERE id = ?", c.params.id!);
  track(c, "list_share");
  return { path: `/${c.me.code}/${r.slug}` };
}
/** POST /lists/:id/copy：複製成自己的一份。 */
export async function copyList(c: Ctx) {
  const [{ r, items }, q] = await Promise.all([whole(c), quotaOf(c)]);
  if (q.used >= q.max) return fail(409, "list_full", `可以建立的 ${q.max} 份都用完了`, { quota: q });
  const id = newId("l");
  const back = undoable(c, "lists.new", "已複製到我的收藏", { id });
  // 封面指定的那一個，換成新的一份裡的編號。
  const ids = new Map(items.map((x) => [x.id, newId("i")]));
  const set = setOf(r);
  await write(c.db, [
    newList(c, { id, title: r.title, sub: r.sub, cover: JSON.stringify({ ...set, item: ids.get(set.item ?? "") ?? null }) }),
    ...items.map((x, i) => st(c.db, "INSERT INTO list_items (id, list_id, kind, ref, on_course, note, pos, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", ids.get(x.id)!, id, x.kind, x.ref, x.on_course, x.note, i, c.now)),
    ...(r.member_id === c.me.id ? [] : [st(c.db, "UPDATE lists SET copies = copies + 1 WHERE id = ?", r.id)]),
    back.stmt,
  ]);
  track(c, "list_copy");
  const [made] = await rows<Counted>(c.db, `${COUNTED} WHERE l.id = ?`, id);
  return { list: (await headsOf(c, [made!], c.me.code))[0] satisfies ListHead | undefined, undo: back.undo };
}

const TAILED = /-[1-9]$/;
/** /TW1234567/我的清單、舊的 /1234567/abc123。 */
export const listAt: AtHook = async (c, parts, owners) => {
  const [a, slug] = parts;
  if (!a || !slug || parts.length > 2 || slug.toLowerCase() === "line") return null;
  // 舊網址只有數字，沒有前面的國碼。
  const who = owners.length || !/^\d{4,20}$/.test(a) ? owners : (await c.roster.byCode(`TW${a}`)).members;
  type Hit = { id: string; title: string; slug: string; member_id: string };
  const [mine, old] = await many<[Hit, Hit]>(
    c.db,
    st(c.db, "SELECT id, title, slug, member_id FROM lists WHERE member_id IN (SELECT value FROM json_each(?)) AND slug = ? ORDER BY member_id = ? DESC, created_at LIMIT 1", JSON.stringify(who), slug.toLowerCase(), TAILED.test(a) ? (who[0] ?? "") : ""),
    st(c.db, "SELECT l.id, l.title, l.slug, l.member_id FROM list_links k JOIN lists l ON l.id = k.list_id WHERE k.path = ?", `${a}/${slug}`.toLowerCase()),
  );
  const hit = mine[0] ?? old[0];
  if (!hit || (await awayOf(c)).has(hit.member_id)) return null;
  const code = (await c.roster.card(hit.member_id).catch(() => null))?.code;
  const path = code ? `/${code}/${hit.slug}` : null;
  return { ...NOWHERE, kind: "list", id: hit.id, title: hit.title, first: [`/lists/${hit.id}`], to: path && path.toLowerCase() !== `/${a}/${slug}`.toLowerCase() ? path : null };
};
export const listCard: CardHook = async (c, { at }) => {
  if (at?.kind !== "list") return null;
  const r = await row<Counted>(c.db, `${COUNTED} WHERE l.id = ?`, at.id);
  if (!r) return null;
  const [who, bg] = await Promise.all([c.roster.card(r.member_id).catch(() => null), setOf(r).mode === "text" ? row<{ k: string }>(c.db, "SELECT pic_key AS k FROM list_backdrops WHERE id = ?", setOf(r).bg ?? "") : null]);
  return { name: r.title, description: r.sub || [who?.name && `${who.name}整理的清單`, `${r.n} 個內容`].filter(Boolean).join("・"), image: bg ? ogImage(bg.k, 0) : null };
};
