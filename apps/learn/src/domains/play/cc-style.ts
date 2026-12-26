/**
 * 我的字幕樣式跟著帳號走：換一支手機打開也一樣（GET／PUT /me/cc-style）。
 * 每一格對不對由前台檢查（apps/app/src/features/play/captions/style.ts 的 ccClean），這裡只收認得的那幾格、限制長度。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row, run } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";

const PARTS = ["size", "color", "bold", "font", "bg", "outline", "shadow", "spacing", "pos"] as const;
type Style = Partial<Record<(typeof PARTS)[number], string | number | boolean>>;
const fits = (v: unknown): v is string | number | boolean => (typeof v === "string" ? v.length <= 20 : typeof v === "number" ? Number.isFinite(v) : typeof v === "boolean");

export async function myCcStyle(c: Ctx): Promise<{ style: Style | null }> {
  const had = await row<{ style_json: string }>(c.db, "SELECT style_json FROM cc_styles WHERE member_id = ?", c.me.id);
  return { style: had ? parse<Style | null>(had.style_json, null) : null };
}
export async function saveCcStyle(c: Ctx): Promise<{ ok: true }> {
  const { style } = await c.body<{ style?: Record<string, unknown> | null }>();
  if (!style || typeof style !== "object") return fail(400, "bad_style", "字幕樣式的格式不對");
  const mine = Object.fromEntries(PARTS.flatMap((k) => (fits(style[k]) ? [[k, style[k]] as const] : [])));
  await run(
    c.db,
    "INSERT INTO cc_styles (member_id, style_json, updated_at) VALUES (?, ?, ?) ON CONFLICT(member_id) DO UPDATE SET style_json = excluded.style_json, updated_at = excluded.updated_at",
    c.me.id, JSON.stringify(mine), c.now,
  );
  return { ok: true };
}
