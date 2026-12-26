/**
 * 標籤＝品牌＋課程的分類。名稱一律讀品牌和課程（全站改名就跟著改），depot_tags 只放永久編號、短網址、圖示、分類的圖。
 * 新的品牌、分類第一次出現時自動拿一個編號；編號永遠不變，/tag/12 印在紙上也不會壞。
 */
import { type DepotTag, type Pic, TAG_SLUG, tagPath } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { pubUrl } from "../catalog/cards.ts";
import type { Catalog, Lesson } from "../catalog/types.ts";

export type TagRow = { no: number; kind: "brand" | "cat"; ref: string; slug: string | null; emoji: string; logo_key: string | null; bg_key: string | null; bg_color: string; art_ver: number; same_no: number | null; old_id: string | null };
export type Tag = Omit<DepotTag, "n"> & { row: TagRow };
export const TAGS = "SELECT no, kind, ref, slug, emoji, logo_key, bg_key, bg_color, art_ver, same_no, old_id FROM depot_tags";

/** 課程上現在有寫的分類（草稿的也算：可以先把圖示和短網址設好）。 */
const names = new WeakMap<Catalog, Set<string>>();
export function catsOf(cat: Catalog): Set<string> {
  let s = names.get(cat);
  if (!s) names.set(cat, (s = new Set(cat.list.flatMap((x) => [...x.cats, ...x.blocks.flatMap((b) => b.cats)]).filter(Boolean))));
  return s;
}

export class TagBook {
  /** 品牌照後台排的順序，分類照名稱。 */
  readonly list: Tag[] = [];
  private readonly byNo = new Map<number, TagRow>();
  private readonly shown = new Map<number, Tag>();
  private readonly byRef = new Map<string, Tag>();
  constructor(cat: Catalog, got: readonly TagRow[]) {
    for (const r of got) this.byNo.set(r.no, r);
    const pic = (key: string | null, ver: number): Pic | null => (key ? { src: pubUrl(key, ver) } : null);
    for (const r of got) {
      if (r.same_no !== null) continue;
      const b = r.kind === "brand" ? cat.brands.get(r.ref) : null;
      // 刪掉的品牌：編號留著不給別人用，但是不再出現。
      if (r.kind === "brand" && !b) continue;
      const t: Tag = {
        no: r.no, kind: r.kind, ref: r.ref, name: b?.name ?? r.ref, emoji: r.emoji, path: tagPath(r), row: r,
        pic: b ? pic(b.logo ?? b.bg, b.ver) : pic(r.logo_key ?? r.bg_key, r.art_ver), bg: (b ? b.bgColor : r.bg_color) || "",
      };
      this.list.push(t);
      this.shown.set(t.no, t);
      this.byRef.set(`${t.kind}:${t.ref}`, t);
    }
    const pos = (t: Tag) => (t.kind === "brand" ? cat.brands.get(t.ref)!.pos : 0);
    this.list.sort((a, b) => (a.kind === b.kind ? pos(a) - pos(b) || a.name.localeCompare(b.name, "zh-Hant") : a.kind === "brand" ? -1 : 1));
  }
  /** 編號 → 標籤；被合併的會走到現在的那一個。 */
  at(no: number): Tag | undefined {
    for (let i = 0; i < 9; i++) {
      const r = this.byNo.get(no);
      if (!r || r.same_no === null) break;
      no = r.same_no;
    }
    return this.shown.get(no);
  }
  /** 這個標籤和併進它的那些：拿掉標籤時，貼著舊編號的也要一起拿掉。 */
  all(no: number): number[] {
    return [...this.byNo.keys()].filter((x) => this.at(x)?.no === no);
  }
  of(kind: "brand" | "cat", ref: string): Tag | undefined {
    return this.byRef.get(`${kind}:${ref}`);
  }
  /** 網址上寫的：編號、短網址、「短網址/編號」（以編號為準）、品牌編號、舊網站的分類編號。 */
  find(key: string): Tag | undefined {
    const parts = key.split("/").filter(Boolean);
    const no = parts.find((x) => /^\d{1,9}$/.test(x));
    if (no) return this.at(Number(no));
    const x = parts[0] ?? "";
    const row = [...this.byNo.values()].find((r) => (r.slug !== null && r.slug === x.toLowerCase()) || r.old_id === x || (r.kind === "brand" && r.ref === x));
    return row && this.at(row.no);
  }
  /** 課程、教材自己帶的標籤：那個區塊和那門課的品牌、分類。 */
  auto(l: Lesson): number[] {
    const [c, b] = [l.course, l.block];
    const out = new Set<number>();
    for (const x of [...(b?.brands ?? []), ...c.brands]) add(out, this.of("brand", x.id));
    for (const x of [...(b?.cats ?? []), ...c.cats]) add(out, this.of("cat", x));
    return [...out];
  }
}
const add = (out: Set<number>, t: Tag | undefined): void => void (t && out.add(t.no));

/** same_no 寫這個＝全站刪掉了這個分類；編號留著，不給別的標籤用。 */
const GONE = -1;
/** got＝剛讀出來的 depot_tags；有新的品牌、分類還沒有編號就補上（以前刪掉、併掉過的名字又有課程在用，就再打開），再讀一次。 */
export async function tagBook(b: Base, cat: Catalog, got: readonly TagRow[]): Promise<TagBook> {
  const has = new Set(got.filter((r) => r.same_no === null).map((r) => `${r.kind}:${r.ref}`));
  const want = [...[...cat.brands.keys()].map((x): [string, string] => ["brand", x]), ...[...catsOf(cat)].sort((a, z) => a.localeCompare(z, "zh-Hant")).map((x): [string, string] => ["cat", x])].filter(([k, x]) => !has.has(`${k}:${x}`));
  if (!want.length) return new TagBook(cat, got);
  await write(b.db, [
    st(b.db, "UPDATE depot_tags SET same_no = NULL WHERE same_no IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value, '$[0]') = depot_tags.kind AND json_extract(j.value, '$[1]') = depot_tags.ref)", JSON.stringify(want)),
    st(b.db, "INSERT OR IGNORE INTO depot_tags (kind, ref, created_at) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]'), ? FROM json_each(?)", b.now, JSON.stringify(want)),
  ]);
  return new TagBook(cat, await rows<TagRow>(b.db, TAGS));
}
export const allTags = async (b: Base): Promise<TagBook> => tagBook(b, await b.catalog(), await rows<TagRow>(b.db, TAGS));

/** 分類全站改名、合在一起、刪掉（to 空白）（後台「分類與場地」）：標籤的編號、圖示、短網址跟著走；併掉的那個編號以後打開的是新的。 */
export const moveTag = (b: Base, from: string, to: string): Stmt[] => !to ? [st(b.db, "UPDATE depot_tags SET same_no = ? WHERE kind = 'cat' AND ref = ? AND same_no IS NULL", GONE, from)] : [
  st(b.db, "UPDATE depot_tags SET ref = ?2 WHERE kind = 'cat' AND ref = ?1 AND NOT EXISTS (SELECT 1 FROM depot_tags WHERE kind = 'cat' AND ref = ?2)", from, to),
  st(b.db, "UPDATE depot_tags SET same_no = (SELECT no FROM depot_tags WHERE kind = 'cat' AND ref = ?2) WHERE kind = 'cat' AND ref = ?1", from, to),
];
/** 復原：併掉、刪掉的分開；只是改名的改回來。 */
export const moveTagBack = (b: Base, from: string, to: string): Stmt[] => [
  st(b.db, "UPDATE depot_tags SET same_no = NULL WHERE kind = 'cat' AND ref = ?", from),
  st(b.db, "UPDATE depot_tags SET ref = ?1 WHERE kind = 'cat' AND ref = ?2 AND NOT EXISTS (SELECT 1 FROM depot_tags WHERE kind = 'cat' AND ref = ?1)", from, to),
];
/** 短網址可不可以用：空白＝不設。 */
export function slugOk(v: unknown): string | null | false {
  const s = typeof v === "string" ? v.trim().toLowerCase() : "";
  return s ? TAG_SLUG.test(s) && s : null;
}
