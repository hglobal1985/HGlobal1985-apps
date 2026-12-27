/** 短網址的第一段（/013、/u40）：可以改名，改了以後舊的永遠轉到新的；別人現在用的、以前用過的都不能拿。 */
import { MEMBER_CODE, SLUG, type SlugRow, isReserved } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { unitsList } from "../../kernel/org.ts";
import { bump } from "../../kernel/versions.ts";
import { slugKey } from "../catalog/load.ts";
import type { Catalog } from "../catalog/types.ts";
import { commit } from "./bulk.ts";
import { fillScope } from "./urls.ts";

type Kind = SlugRow["kind"];
const TAKEN = "已經有人用了，請換一個";
/** GET /studio/slugs/why?kind=&id=&slug=：打字的時候先問有沒有人用（id 空白＝還沒建立的新系列）。 */
export async function slugTaken(c: Ctx): Promise<{ why: string }> {
  const used = (await c.catalog()).slugs.get(slugKey((c.q("slug") ?? "").trim()));
  return { why: used && (used.kind !== c.q("kind") || used.id !== c.q("id")) ? TAKEN : "" };
}
/** 檢查並回要做的事；取的名稱不能用就直接說明。 */
export function setSlug(b: Base, cat: Catalog, kind: Kind, id: string, slug: string): Stmt[] {
  const now = cat.slugOf.get(`${kind}:${id}`) ?? "";
  if (slug === now) return [];
  if (!slug) return fail(400, "check", "短網址給過就會一直有效，不能拿掉，可以改成別的名稱");
  if (!SLUG.test(slug)) return fail(400, "check", "短網址要 2 到 30 個字，只能用英文、數字和「-」");
  if (isReserved(slug) || MEMBER_CODE.test(slug)) return fail(400, "check", "這個名稱網站自己要用，請換一個");
  const used = cat.slugs.get(slugKey(slug));
  if (used && (used.kind !== kind || used.id !== id)) return fail(409, "taken", `「${slug}」${TAKEN}`);
  // 只改大小寫：同一個網址，換寫法就好。
  if (now && slugKey(now) === slugKey(slug)) return [st(b.db, "UPDATE slugs SET slug = ? WHERE slug = ?", slug, now)];
  return [
    st(b.db, "UPDATE slugs SET moved = 1 WHERE kind = ? AND target_id = ?", kind, id),
    used ? st(b.db, "UPDATE slugs SET moved = 0, slug = ? WHERE slug = ?", slug, slug) : st(b.db, "INSERT INTO slugs (slug, kind, target_id, moved, created_at) VALUES (?, ?, ?, 0, ?)", slug, kind, id, b.now),
  ];
}

/** 分類沒有另外一份名單：課程和區塊上寫了什麼就有什麼。 */
const catsOf = (cat: Catalog): Set<string> => new Set(cat.list.flatMap((x) => [...x.cats, ...x.blocks.flatMap((b) => b.cats)]).filter(Boolean));
/** 後台「短網址」：全部中心、分類和系列，現在的和以前的。 */
export async function slugList(c: Ctx): Promise<{ items: SlugRow[] }> {
  const [cat, units, list] = await Promise.all([c.catalog(), unitsList(c), rows<{ slug: string; kind: string; target_id: string; moved: number }>(c.db, "SELECT slug, kind, target_id, moved FROM slugs WHERE kind IN ('center', 'series', 'cat') ORDER BY created_at")]);
  const old = (kind: string, id: string) => list.filter((r) => r.moved && r.kind === kind && r.target_id === id).map((r) => r.slug);
  const line = (kind: Kind, id: string, name: string): SlugRow => ({ kind, id, name, slug: cat.slugOf.get(`${kind}:${id}`) ?? "", old: old(kind, id) });
  return { items: [...units.filter((u) => u.active).map((u) => line("center", u.id, u.name)), ...[...catsOf(cat)].map((n) => line("cat", n, n)), ...[...cat.series.values()].map((s) => line("series", s.id, s.title))] };
}
/** 改短網址。第一次有短網址時，底下還沒有網址的卡一起補上。 */
export async function saveSlug(c: Ctx, kind: string, id: string, slug: unknown): Promise<SlugRow> {
  const cat = await c.catalog();
  const name = kind === "series" ? cat.series.get(id)?.title : kind === "center" ? (await unitsList(c)).find((u) => u.id === id)?.name : kind === "cat" && catsOf(cat).has(id) ? id : undefined;
  if (!name) return notFound("這個中心、系列或分類");
  const k = kind as Kind;
  const list = setSlug(c, cat, k, id, String(slug ?? "").trim());
  if (list.length) {
    await commit(c, [...list, ...(k === "cat" || cat.slugOf.has(`${k}:${id}`) ? [] : fillScope(c, cat, k, id)), audit(c, "slug", k, id, `「${name}」的短網址改成 ${String(slug)}`), bump(c.db, "catalog")]);
  }
  return (await slugList(c)).items.find((r) => r.kind === kind && r.id === id)!;
}
