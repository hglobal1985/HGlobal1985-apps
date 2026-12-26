import { findPeople } from "../admin/people.ts";
import { type Routes, get, post, put } from "../../kernel/router.ts";
import { cancel, join, joinPage, myOrders } from "./join.ts";
import { review, reviewCsv, reviewPage, takeOut } from "./review.ts";
import { rosterCsv, rosterPage } from "./roster.ts";
import { acceptInvite, invitePage, makeInvite, ruleList, saveRule } from "./rules.ts";
import { regStats } from "./stats.ts";

export const routes: Routes = [
  /** 報名頁：訪客也看得到內容，按了先登入。 */
  get("/courses/:id/join", "guest", joinPage),
  get("/orders", "member", myOrders),
  post("/orders", "ready", join),
  post("/orders/:id/cancel", "ready", cancel),
  /** 審核：總部、會長、這一堂的幫手、指定的人都可以，範圍在 desk.ts。 */
  get("/orders/review", "ready", reviewPage),
  get("/orders/review.csv", "ready", reviewCsv),
  post("/orders/review", "ready", review),
  post("/orders/:id/out", "ready", takeOut),
  get("/courses/:id/roster", "ready", rosterPage),
  get("/courses/:id/roster.csv", "ready", rosterCsv),
  post("/courses/:id/helper-invites", "ready", makeInvite),
  get("/helper-invites/:token", "ready", invitePage),
  post("/helper-invites/:token/accept", "ready", acceptInvite),
  get("/admin/review-rules/people", "page:review-rules", findPeople),
  get("/admin/review-rules", "page:review-rules", ruleList),
  put("/admin/review-rules", "page:review-rules", saveRule),
  get("/admin/reg-stats", "page:reg-stats", regStats),
];
