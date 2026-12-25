/** GET /session/ways：大門要畫哪幾顆登入，照這支手機排好順序。 */
import type { Ctx } from "../../kernel/ctx.ts";

export type Way = { id: "line" | "google" | "apple"; label: string };
const ALL: Way[] = [{ id: "line", label: "LINE" }, { id: "apple", label: "Apple" }, { id: "google", label: "Google" }];

/** 蘋果的手機和電腦：Apple 第一；其他、還有在 LINE 裡面打開的：LINE 第一。Google 一律最後（杜杜龍 2026-12-21）。 */
export function orderFor(ua: string, ways: Way[]): Way[] {
  const apple = /iPhone|iPad|Macintosh/.test(ua) && !/\bLine\//i.test(ua);
  const rank = apple ? ["apple", "line", "google"] : ["line", "apple", "google"];
  return [...ways].sort((a, b) => rank.indexOf(a.id) - rank.indexOf(b.id));
}
/** 會員中心開著哪幾種（記一分鐘）。問不到就三種都畫：大門一定要畫得出來，按下去再說。 */
export async function ways(c: Ctx): Promise<{ ways: Way[] }> {
  let open = c.mem.note<string[]>("session.ways");
  if (!open) {
    open = await c.id.call<{ providers: { id: string }[] }>("login/open").then((r) => r.providers.map((p) => p.id), () => undefined);
    if (open?.length) c.mem.keep("session.ways", open, 60_000);
  }
  return { ways: orderFor(c.req.headers.get("user-agent") ?? "", open?.length ? ALL.filter((w) => open.includes(w.id)) : ALL) };
}
