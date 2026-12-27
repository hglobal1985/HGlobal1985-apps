/** 讚、留言、分享次數、訂閱（負責：2 看）。 */
import type { Domain } from "../../kernel/domain.ts";
import { type Routes, del, get, post, put } from "../../kernel/router.ts";
import { iso } from "../../shared.ts";
import { followRoutes } from "./follow.ts";
import { likeRoutes } from "./like.ts";
import { back, gone, left, merged, split } from "./merge.ts";
import { likers, listComments, names } from "./read.ts";
import { reportComment, reportTodos, settle, sweep } from "./reports.ts";
import { tables } from "./tables.ts";
import { addComment, blockWriter, dropComment, editComment, pinComment, shared, undoGone } from "./write.ts";

const DAY = 86_400_000;
const talkRoutes: Routes = [
  get("/comments", "guest", listComments, { calm: true }),
  get("/comments/names", "guest", names, { calm: true }),
  post("/comments", "guest", addComment, { calm: true }),
  put("/comments/:id", "guest", editComment, { calm: true }),
  del("/comments/:id", "guest", dropComment, { calm: true }),
  post("/comments/:id/pin", "member", pinComment),
  post("/comments/:id/block", "member", blockWriter),
  post("/comments/:id/report", "member", reportComment),
  post("/comments/:id/settle", "ready", settle),
  get("/likers", "guest", likers, { calm: true }),
  post("/shared", "guest", shared, { calm: true }),
];
export const social: Domain = {
  name: "social",
  routes: [...talkRoutes, ...followRoutes, ...likeRoutes],
  tables,
  undos: { "social.gone": undoGone },
  merged,
  split,
  gone, left, back,
  todos: [reportTodos],
  crons: [{ name: "social.sweep", label: "清掉刪除超過一天的留言", every: "daily@03:50", run: async (j) => ({ note: `清掉 ${await sweep(j, iso(j.ms - DAY), iso(j.ms - 90 * DAY))} 則` }) }],
};
