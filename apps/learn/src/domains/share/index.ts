/** 短網址、舊網址、分享預覽卡（負責：帶頭）。 */
import type { Domain } from "../../kernel/domain.ts";
import { fail } from "../../kernel/http.ts";
import { get } from "../../kernel/router.ts";
import { resolveAt } from "./at.ts";

export const share: Domain = {
  name: "share",
  tables: {},
  routes: [get("/at", "guest", (c) => resolveAt(c, c.q("path") ?? fail(400, "bad_path", "少了網址"), c.q("search") ?? ""))],
};
export { partsOf, resolveAt } from "./at.ts";
export { lessonAt, lessonCard, lessonMoved, metaOf, ogImage } from "./cards.ts";
