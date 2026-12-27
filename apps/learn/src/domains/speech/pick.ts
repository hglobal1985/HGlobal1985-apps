/** 後台選「要轉哪幾支」：直接點的、一整個系列、一門課、一個中心、或全部；和一支大約要轉幾分鐘。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import type { Lesson } from "../catalog/types.ts";
import { belongOf, groupOf } from "../catalog/where.ts";
import { PART, lessonsBySrc, neededParts } from "./src.ts";
import type { Row } from "./store.ts";

/** 還沒量過長度的，用影片長度估要轉幾分鐘（只算教材用得到的那幾段）。不知道長度當成一小時。 */
export function minutesOf(using: readonly Lesson[] | undefined, r: Pick<Row, "parts"> | undefined): number {
  if (r?.parts) return r.parts;
  const sec = using?.[0]?.media?.seconds ?? 0;
  if (!sec) return PART;
  const total = Math.max(1, Math.ceil(sec / PART));
  return (neededParts(using ?? [], total) ?? { length: total }).length;
}
/** 這一筆教材算在哪一組（系列、中心、課程）。 */
export const keysOf = (l: Lesson, by: string): { id: string; title: string; sub: string; path: string }[] => {
  const k = l.course;
  if (by === "series") return ((g) => [{ id: g.key || "none", title: g.name, sub: "", path: "" }])(groupOf(k));
  if (by === "center") return k.hosts.flatMap((h) => (h.unit ? [{ id: h.unit, title: h.name, sub: "", path: "" }] : []));
  return [{ id: k.id, title: k.title, sub: belongOf(k), path: k.path }];
};
export type Wanted = { src?: unknown; by?: unknown; id?: unknown; all?: unknown };
/** 選到哪幾支：直接給來源，或「這個系列、這門課、這個中心」，或全部。 */
export async function chosen(c: Ctx, b: Wanted): Promise<string[]> {
  const cat = await c.catalog();
  const by = lessonsBySrc(cat);
  if (Array.isArray(b.src)) {
    const known = new Set((await rows<{ src: string }>(c.db, "SELECT src FROM transcripts WHERE src IN (SELECT value FROM json_each(?))", JSON.stringify(b.src))).map((r) => r.src));
    return b.src.filter((x): x is string => typeof x === "string" && (by.has(x) || known.has(x))).slice(0, 3000);
  }
  if (b.all === true) return [...by.keys()];
  return typeof b.by === "string" && typeof b.id === "string" ? [...by].filter(([, using]) => using.some((l) => keysOf(l, b.by as string).some((k) => k.id === b.id))).map(([src]) => src) : [];
}
