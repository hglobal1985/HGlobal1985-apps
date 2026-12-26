/** 分享出去的預覽卡（標籤頁、檔案庫首頁）；以前的 /f/<檔案庫編號> 現在是哪一筆教材。 */
import { DEPOT_NAME } from "../../shared.ts";
import type { CardHook } from "../../kernel/at.ts";
import type { Base } from "../../kernel/base.ts";
import { row } from "../../kernel/db.ts";
import { fileOf } from "../media/dl.ts";
import { ogImage } from "../share/cards.ts";
import { lessonPath } from "../social/talk.ts";
import { shelfOf } from "./items.ts";
import { counted, countTags } from "./page.ts";
import type { Tag } from "./tags.ts";

/** 檔案庫現在沒有自己的檔案頁，檔案都在課程裡；以前分享出去的網址帶去那一筆教材。 */
export async function movedFile(b: Base, id: string): Promise<string | null> {
  const r = await row<{ file_id: string }>(b.db, "SELECT file_id FROM depot_old WHERE id = ?", id);
  const hit = r && fileOf(await b.catalog(), r.file_id);
  return hit ? lessonPath(hit.lesson) : null;
}
/** 標籤的圖做成 LINE 讀得懂的 JPG。 */
async function tagImage(b: Base, t: Tag): Promise<string | null> {
  if (t.kind === "cat") return t.row.logo_key || t.row.bg_key ? ogImage((t.row.logo_key ?? t.row.bg_key)!, t.row.art_ver) : null;
  const x = (await b.catalog()).brands.get(t.ref);
  return x?.logo || x?.bg ? ogImage((x.logo ?? x.bg)!, x.ver) : null;
}
export const depotCard: CardHook = async (c, page) => {
  const [a, ...rest] = page.parts;
  if (a !== "tag" && a !== "files") return null;
  const s = await shelfOf(c);
  const items = s.items.filter(counted);
  const t = s.tags.find(a === "tag" ? rest.join("/") : (page.q.get("tag") ?? page.q.get("brand") ?? ""));
  if (!t) return a === "files" ? { title: DEPOT_NAME, description: `共 ${items.length} 個檔案` } : null;
  return { title: [t.name, t.emoji, DEPOT_NAME].filter(Boolean).join(" "), description: `共 ${countTags(items).get(t.no) ?? 0} 個檔案`, image: await tagImage(c, t) };
};
