/** 標籤直接新增與申請（杜杜龍 2026-12-21，規則見 docs/rules/file-manager.md「貼標籤面板直接新增標籤」）。 */
import { ensureBrandCards } from "../brand-cards.ts";
import { ensureTreasureLinks } from "../treasure-box.ts";
import { audit, type Ctx, fail } from "./base.ts";
import { randomId } from "./media.ts";
import { syncFileCats } from "./files.ts";

export type TagKind = "brand" | "cat";
export const tagKindOf = (v: unknown): TagKind => (v === "cat" ? "cat" : "brand");
export const tagName = (v: unknown) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, 40) : "");

/** 新增一個標籤（同名已經有就直接回那一個）：品牌＝brand_logos；分類＝課程分類詞庫＋file_cats。 */
export async function createFileTag(ctx: Ctx, actor: string, kind: TagKind, name: string): Promise<{ id: string; name: string; kind: TagKind }> {
  if (!name) fail(400, "name_required", "請輸入標籤名稱");
  const db = ctx.db;
  if (kind === "brand") {
    const have = await db.prepare("SELECT id FROM brand_logos WHERE name = ?").bind(name).first<{ id: string }>();
    if (have) return { id: have.id, name, kind };
    const id = `b${randomId(7)}`;
    const max = await db.prepare("SELECT COALESCE(MAX(sort_order), 0) AS m FROM brand_logos").first<{ m: number }>();
    await db.batch([db.prepare("INSERT INTO brand_logos (id, name, sort_order) VALUES (?, ?, ?)").bind(id, name, (max?.m ?? 0) + 1), audit(db, actor, "brand.create", "brand", id, name)]);
    await ensureBrandCards(ctx.env, id).catch(() => undefined);
    await ensureTreasureLinks(ctx.env, id).catch(() => undefined);
    return { id, name, kind };
  }
  await db.prepare("INSERT OR IGNORE INTO keywords (kind, value) VALUES ('category', ?)").bind(name).run().catch(() => undefined);
  await syncFileCats(db, [name], true);
  const row = await db.prepare("SELECT id FROM file_cats WHERE name = ?").bind(name).first<{ id: string }>();
  if (!row) return fail(500, "tag_failed", "新增分類失敗，請再試一次");
  await audit(db, actor, "filecat.create", "file_cat", row.id, name).run();
  return { id: row.id, name, kind };
}
