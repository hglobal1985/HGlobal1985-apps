/**
 * 在行動大學改微信影片的名字、說明、標籤，也改到 NAS 上（杜杜龍 2027-01-02）：檔名（三個檔一起）和資料檔的標題、說明文字、標籤。
 * 改的時候只記「這一支要比一比」（markNas）；NAS 每十分鐘來問，這裡比「現在的樣子」和「NAS 上次送來的樣子」，不一樣的才給它。
 * NAS 改好會再送一次，兩邊就一樣了。兩邊同時改：以行動大學為準。
 */
import { DEPOT, type FileOrigin } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, parse, rows, st, write } from "../../kernel/db.ts";
import { ROOT, sameName, tagsFor } from "./nas.ts";
import { allTags } from "./tags.ts";

/** 一輪最多給幾支；輪過的排到最後，改不動的不會一直擋在前面。 */
const PER = 50;
const LIST = "(SELECT value FROM json_each(?))";
export type NasEdit = { id: string; title: string; caption: string; tags: string[]; /** 名字改過：檔名也要換。 */ name: boolean };

/** 這幾個檔案改過名字、說明或標籤；不是 NAS 的影片就沒事。 */
export const markNas = (b: Base, ids: readonly string[]): Stmt =>
  st(b.db, `INSERT INTO nas_edits (file_id, at) SELECT id, ? FROM locker_files WHERE id IN ${LIST} AND owner_id = ? AND src_ref LIKE 'nas:%' ON CONFLICT(file_id) DO UPDATE SET at = excluded.at`, b.now, JSON.stringify(ids), DEPOT);

export async function nasEdits(b: Base): Promise<NasEdit[]> {
  const list = await rows<{ id: string; src_ref: string; name: string; tags_json: string | null; origin_json: string | null; nos: string }>(
    b.db,
    `SELECT f.id, f.src_ref, f.name, f.tags_json, f.origin_json, (SELECT json_group_array(t.tag_no) FROM depot_file_tags t WHERE t.file_id = f.id) AS nos
     FROM nas_edits e CROSS JOIN locker_files f ON f.id = e.file_id AND f.deleted_at IS NULL ORDER BY e.at LIMIT ${PER}`,
  );
  if (!list.length) return [];
  const [tag, book] = await Promise.all([tagsFor(b, []), allTags(b)]);
  const root = tag(ROOT);
  /** 標籤編號 → 寫回去的字；品牌用中文的那一半就認得回來。 */
  const nameFor = (no: number): string | undefined => {
    const name = book.at(no)?.name;
    const han = name?.replace(/[^\p{Script=Han}]+/gu, "");
    return han && tag(han) === no ? han : name;
  };
  const [same, out]: [string[], NasEdit[]] = [[], []];
  for (const f of list) {
    const o = parse<FileOrigin | null>(f.origin_json, null);
    const nas = o?.nas;
    // 標籤有兩個地方可以改：檔案頁的 #標籤（tags_json）、檔案庫的分類（depot_file_tags）；兩邊加的、拿掉的都算。
    const mine = parse<string[]>(f.tags_json, []);
    const stuck = new Set(parse<number[]>(f.nos, []).flatMap((n) => book.at(n)?.no ?? []));
    const was = new Set((nas?.tags ?? []).map(tag));
    const typed = mine.filter((n) => !nas?.tags.includes(n));
    const had = new Set([...was, ...typed.map(tag), root]);
    const tags = [...new Set([
      ...(nas?.tags ?? []).filter((n) => mine.includes(n) && (tag(n) === undefined || tag(n) === root || stuck.has(tag(n)!))),
      ...typed,
      ...[...stuck].filter((no) => !had.has(no)).flatMap((no) => nameFor(no) ?? []),
    ])].slice(0, 40);
    const caption = o?.caption ?? "";
    const name = !!nas && !sameName(f.name, nas.title);
    if (!nas || (!name && caption === nas.caption && tags.join("\n") === nas.tags.join("\n"))) same.push(f.id);
    else out.push({ id: f.src_ref.slice(4), title: name ? f.name.replace(/\.mp4$/i, "") : nas.title, caption, tags, name });
  }
  const sent = list.filter((f) => !same.includes(f.id)).map((f) => f.id);
  await write(b.db, [
    same.length > 0 && st(b.db, `DELETE FROM nas_edits WHERE file_id IN ${LIST}`, JSON.stringify(same)),
    sent.length > 0 && st(b.db, `UPDATE nas_edits SET at = ? WHERE file_id IN ${LIST}`, b.now, JSON.stringify(sent)),
  ]);
  return out;
}
