/** 短網址、分享（負責：帶頭）。 */
import type { At } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { Domain } from "../../kernel/domain.ts";
import { fail } from "../../kernel/http.ts";
import { get } from "../../kernel/router.ts";
import { courseAt, slugKey } from "../catalog/load.ts";

const NONE: At = { kind: "none", id: "", to: null, first: [] };
/** /013、/013/5、/u40/12、/course/88、/TW1234567 是什麼。 */
export async function resolveAt(c: Ctx, path: string): Promise<At> {
  const cat = await c.catalog();
  const [a = "", b = "", rest = ""] = path.split("/").filter(Boolean).map((x) => decodeURIComponent(x));
  if (!a) return NONE;
  const course = b ? (a === "course" ? cat.list.find((x) => x.id === b || String(x.no) === b) : courseAt(cat, a, b)?.course) : undefined;
  if (course) {
    // 後面還有一段（單一教材的分享編號）要留著。
    const to = course.path + (rest ? `/${rest}` : "");
    return { kind: "course", id: course.id, to: to.toLowerCase() === path.toLowerCase().replace(/\/$/, "") ? null : to, first: [`/courses/${course.id}`] };
  }
  const hit = cat.slugs.get(slugKey(a));
  if (hit) {
    const now = cat.slugOf.get(`${hit.kind}:${hit.id}`);
    const kind = hit.kind as At["kind"];
    return { kind, id: hit.id, to: hit.moved && now ? `/${now}${b ? `/${b}` : ""}` : null, first: [kind === "center" ? `/centers/${hit.id}` : kind === "series" ? `/series/${hit.id}` : `/people/${hit.id}`] };
  }
  return NONE;
}
export const share: Domain = {
  name: "share",
  tables: {},
  routes: [get("/at", "guest", (c) => resolveAt(c, c.q("path") ?? fail(400, "bad_path", "少了網址")))],
};
