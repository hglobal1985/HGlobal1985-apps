/** 後台「檔案」：總覽和統計、操作紀錄、每個標籤的圖示、短網址和圖片。 */
import { DEPOT, DEPOT_TYPES, type DepotAdmin, type DepotFile, type DepotLog, type DepotTagEdit, type DepotTwins, iso } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { pubUrl } from "../catalog/cards.ts";
import type { Undone } from "../locker/desk.ts";
import { AWAY } from "../locker/edit.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { image } from "../studio/clean.ts";
import { type Item, looksOf, shelfOf, toFiles } from "./items.ts";
import { type LogRaw, countTags, sayLog, toTag } from "./page.ts";
import { TAGS, type Tag, type TagRow, allTags, slugOk } from "./tags.ts";

const TOP = 10;
type Twins = Omit<DepotTwins, "files"> & { list: Item[] };
/** 可能重複：檔名一樣，或同一種影片一樣長（30 秒以上）。只提醒，要不要刪由人決定；fine＝看過、按了「不是重複」的。 */
function twinsOf(items: readonly Item[], fine: Iterable<string>): Twins[] {
  const by = new Map<string, Pick<Twins, "why" | "list">>();
  const put = (why: Twins["why"], k: string, x: Item) => void by.set(`${why}:${k}`, { why, list: [...(by.get(`${why}:${k}`)?.list ?? []), x] });
  for (const x of items) {
    put("name", x.name.normalize("NFKC").trim().toLowerCase(), x);
    if (x.seconds > 30) put("long", `${x.type}:${x.seconds}`, x);
  }
  const seen = new Set(fine);
  return [...by.values()].flatMap(({ why, list }) => {
    const key = list.map((x) => x.id).sort().join("+");
    return list.length < 2 || seen.has(key) ? [] : seen.add(key) && [{ key, why, list }];
  });
}
const FINE = "SELECT key FROM depot_fine";
/** POST /admin/depot/fine { key }：這一組不是重複，以後不列。 */
export async function setFine(c: Ctx): Promise<Undone> {
  const { key } = await c.body<{ key?: unknown }>();
  const [s, fine] = await Promise.all([shelfOf(c), rows<{ key: string }>(c.db, FINE)]);
  const t = twinsOf(s.items, fine.map((x) => x.key)).find((x) => x.key === key) ?? notFound("這一組檔案");
  const u = undoable(c, "depot.fine", "以後不再列出這一組", { key: t.key });
  await write(c.db, [st(c.db, "INSERT OR IGNORE INTO depot_fine (key, by_id, at) VALUES (?, ?, ?)", t.key, c.me.id, c.now), audit(c, "depot.fine", "file", t.list[0]!.id, [...new Set(t.list.map((x) => x.name))].join("、")), u.stmt]);
  return { undo: u.undo };
}
export const undoFine = async (c: Ctx, d: { key: string }): Promise<void> => void (await run(c.db, "DELETE FROM depot_fine WHERE key = ?", d.key));
/** GET /admin/depot */
export async function overview(c: Ctx): Promise<DepotAdmin> {
  const s = await shelfOf(c);
  const { items } = s;
  const look = await looksOf(c, s);
  const keys = items.flatMap((x) => (x.key ? [x.key] : []));
  const [bin, asks, fine, top, subs, thumbs] = await many<[{ n: number }, { n: number }, { key: string }, { file_id: string; n: number }, { kind: string; target_id: string; n: number }, { key: string }]>(
    c.db,
    st(c.db, `SELECT COUNT(*) AS n FROM locker_files WHERE owner_id = ? AND deleted_at IS NOT NULL AND deleted_by IS NOT '${AWAY}'`, DEPOT),
    st(c.db, "SELECT COUNT(*) AS n FROM depot_asks WHERE state = 'wait'"),
    st(c.db, FINE),
    st(c.db, "SELECT file_id, COUNT(*) AS n FROM downloads WHERE at > ? GROUP BY file_id ORDER BY n DESC LIMIT 200", iso(c.ms - 30 * 86_400_000)),
    st(c.db, "SELECT kind, target_id, COUNT(*) AS n FROM follows WHERE kind IN ('brand', 'tag') GROUP BY kind, target_id"),
    st(c.db, "SELECT b.key FROM json_each(?) j CROSS JOIN blobs b ON b.key = j.value WHERE b.thumb_key IS NOT NULL", JSON.stringify(keys)),
  );
  const sum = (list: readonly Item[], of: (x: Item) => number) => list.reduce((n, x) => n + of(x), 0);
  const has = new Set(thumbs.map((x) => x.key));
  const n = countTags(items);
  const fans = new Map(subs.map((x) => [`${x.kind}:${x.target_id}`, x.n]));
  // 同一份檔案放在好幾堂課：下載次數加在一起。
  const down = new Map<Item, number>();
  for (const r of top) {
    const x = s.byId.get(r.file_id);
    if (x) down.set(x, (down.get(x) ?? 0) + r.n);
  }
  const best = [...down].sort((a, z) => z[1] - a[1]).slice(0, TOP);
  const twins = twinsOf(items, fine.map((x) => x.key)).slice(0, 30).map((t) => ({ ...t, list: t.list.slice(0, 6) }));
  const shown = new Map((await toFiles(c, s, look, [...new Set([...best.map(([x]) => x), ...twins.flatMap((t) => t.list)])])).map((f) => [s.byId.get(f.id)!, f]));
  const file = (x: Item): DepotFile => shown.get(x)!;
  return {
    types: DEPOT_TYPES.flatMap((t) => {
      if (t.key === "all") return [];
      const list = items.filter((x) => x.type === t.key);
      return [{ key: t.key, label: t.label, n: list.length, bytes: sum(list, (x) => x.size), views: sum(list, (x) => x.views), downloads: sum(list, (x) => x.downloads) }];
    }),
    tags: s.tags.list.filter((t) => n.has(t.no)).map((t) => {
      const list = items.filter((x) => x.tags.has(t.no));
      return { ...toTag(t, list.length), bytes: sum(list, (x) => x.size), downloads: sum(list, (x) => x.downloads), subs: fans.get(t.kind === "brand" ? `brand:${t.ref}` : `tag:${t.no}`) ?? 0 };
    }),
    total: { n: items.length, own: items.filter((x) => x.own).length, bytes: sum(items, (x) => x.size), loose: items.filter((x) => !x.tags.size).length, bin: bin[0]?.n ?? 0, bare: items.filter((x) => x.key && !x.own?.thumb && !has.has(x.key)).length, asks: asks[0]?.n ?? 0 },
    top: best.map(([x, k]) => ({ file: file(x), n: k })), twins: twins.map(({ key, why, list }) => ({ key, why, files: list.map(file) })),
  };
}
/** GET /admin/depot/log?after=：一次動很多個的併成一列。 */
export async function logPage(c: Ctx): Promise<{ items: DepotLog[]; next: string | null }> {
  const list = await rows<LogRaw>(
    c.db, "SELECT id, at, by_id, action, kind, target_id, detail FROM audit WHERE kind = 'file' AND id < ? AND action >= 'depot.' AND action < 'depot/' ORDER BY id DESC LIMIT 200", c.qn("after", Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER),
  );
  const out: (LogRaw & { n: number })[] = [];
  for (const r of list) {
    const last = out.at(-1);
    if (last && last.at === r.at && last.by_id === r.by_id && last.action === r.action) last.n++;
    else out.push({ ...r, n: 1 });
  }
  const say = await sayLog(c, out);
  return { items: say.map((x, i) => ({ ...x, detail: out[i]!.n > 1 ? `${x.detail}（一次 ${out[i]!.n} 個）` : x.detail })), next: list.length === 200 ? String(list.at(-1)!.id) : null };
}

// ───────────── 標籤的樣子 ─────────────
const toEdit = (t: Tag, n: number, brand?: { logo: string | null; bg: string | null; ver: number }): DepotTagEdit => {
  const [logo, cover, ver] = brand ? [brand.logo, brand.bg, brand.ver] : [t.row.logo_key, t.row.bg_key, t.row.art_ver];
  return { ...toTag(t, n), slug: t.row.slug, logo: logo && pubUrl(logo, ver), cover: cover && pubUrl(cover, ver) };
};
/** GET /admin/depot/tags：沒有檔案在用的也列，可以先設好。 */
export async function tagsPage(c: Ctx): Promise<{ items: DepotTagEdit[] }> {
  const s = await shelfOf(c);
  const n = countTags(s.items);
  return { items: s.tags.list.map((t) => toEdit(t, n.get(t.no) ?? 0, t.kind === "brand" ? s.cat.brands.get(t.ref) : undefined)) };
}
/** 圖示只收一個表情符號。 */
function emojiIn(v: unknown): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return "";
  const one = [...new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }).segment(s)][0]!.segment;
  return /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(one) ? one : fail(400, "bad_emoji", "圖示請選一個表情符號");
}
type Look = Pick<TagRow, "slug" | "emoji" | "logo_key" | "bg_key" | "bg_color">;
const putLook = (c: Ctx, no: number, x: Look) =>
  st(c.db, "UPDATE depot_tags SET slug = ?, emoji = ?, logo_key = ?, bg_key = ?, bg_color = ?, art_ver = art_ver + 1 WHERE no = ?", x.slug, x.emoji, x.logo_key, x.bg_key, x.bg_color, no);
/** PUT /admin/depot/tags/:no { slug?, emoji?, logo?, cover?, bg? }：品牌的圖到品牌那一頁改，這裡只改短網址和圖示。 */
export async function editTag(c: Ctx): Promise<Undone> {
  const t = (await allTags(c)).at(Number(c.params["no"])) ?? notFound("這個標籤");
  const b = await c.body<Record<string, unknown>>();
  const was: Look = { slug: t.row.slug, emoji: t.row.emoji, logo_key: t.row.logo_key, bg_key: t.row.bg_key, bg_color: t.row.bg_color };
  const now: Look = { ...was };
  if ("slug" in b) {
    const slug = slugOk(b["slug"]);
    if (slug === false) return fail(400, "bad_slug", "短網址用 2～30 個小寫英文、數字或「-」，第一個字要是英文");
    if (slug && (await rows(c.db, "SELECT no FROM depot_tags WHERE slug = ? AND no <> ?", slug, t.no)).length) return fail(409, "duplicate", "這個短網址已經有別的標籤在用了");
    now.slug = slug;
  }
  if ("emoji" in b) now.emoji = emojiIn(b["emoji"]);
  if (t.kind === "cat") {
    const pic = (v: unknown): string | null => (v === null || v === "" ? null : (image(v) ?? fail(400, "bad_image", "這張圖不能用，請重新選一張")));
    if ("logo" in b) now.logo_key = pic(b["logo"]);
    if ("cover" in b) now.bg_key = pic(b["cover"]);
    if ("bg" in b) now.bg_color = typeof b["bg"] === "string" && /^#[0-9a-f]{6}$/i.test(b["bg"]) ? b["bg"].toUpperCase() : "";
  }
  if ((Object.keys(was) as (keyof Look)[]).every((k) => was[k] === now[k])) return { undo: null };
  const u = undoable(c, "depot.tag", "標籤改好了", { no: t.no, was });
  await write(c.db, [putLook(c, t.no, now), audit(c, "depot.tag.edit", "file", "", t.name), u.stmt]);
  await dropFiles(c, [was.logo_key, was.bg_key].filter((k) => k && k !== now.logo_key && k !== now.bg_key), "replaced", c.me.id);
  return { undo: u.undo };
}
export async function undoTag(c: Ctx, d: { no: number; was: Look }): Promise<void> {
  const now = (await rows<TagRow>(c.db, `${TAGS} WHERE no = ?`, d.no))[0];
  await write(c.db, [putLook(c, d.no, d.was), keepFiles(c, [d.was.logo_key, d.was.bg_key])]);
  await dropFiles(c, [now?.logo_key, now?.bg_key].filter((k) => k && k !== d.was.logo_key && k !== d.was.bg_key), "replaced", c.me.id);
}
