/** 報名、審核、名單、誰可以審、這一堂幫手的邀請（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { undoCancel, undoJoin } from "./join.ts";
import { orderTodos, undoReview } from "./review.ts";
import { routes } from "./routes.ts";
import { undoRule } from "./rules.ts";
import { tables } from "./tables.ts";
import { tell } from "./tell.ts";

export const orders: Domain = {
  name: "orders",
  tables,
  routes,
  undos: { "orders.join": undoJoin, "orders.cancel": undoCancel, "orders.review": undoReview, "orders.rule": undoRule },
  todos: [orderTodos],
  jobs: { "orders.tell": { label: "通知報名結果", lane: "fast", maxTries: 5, run: tell } },
};
