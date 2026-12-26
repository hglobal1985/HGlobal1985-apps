/** 首頁：小樹、三件小事、接著看、連續天數；「我的」：學習數字、格子、學習紀錄、陪伴夥伴（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { st } from "../../kernel/db.ts";
import { get, post } from "../../kernel/router.ts";
import { twDay } from "../../shared.ts";
import { historyPage, likesPage, mePage, stagePage } from "./me.ts";
import { homePage, quoteOf, water } from "./page.ts";
import { tables } from "./tables.ts";
import { badgeTargets } from "../achieve/badges.ts";
import { previewTasks, taskOptions } from "./tasks.ts";
import { askMate, letLead, matePage, picksFor, sendFlower, teamPage } from "./team.ts";

export const home: Domain = {
  name: "home",
  tables,
  routes: [
    get("/home", "guest", homePage),
    get("/me", "guest", mePage),
    get("/me/history", "member", historyPage),
    get("/me/likes", "member", likesPage),
    get("/me/stage", "member", stagePage),
    get("/me/team", "member", teamPage),
    get("/me/team/:id", "member", matePage),
    get("/me/team/:id/picks", "member", picksFor),
    post("/me/team/:id/ask", "ready", askMate),
    post("/me/team/:id/let", "ready", letLead),
    post("/me/team/:id/flower", "ready", sendFlower),
    post("/home/water", "member", water, { calm: true }),
    get("/admin/tasks/options", "page:tasks", taskOptions),
    get("/admin/tasks/targets", "page:tasks", badgeTargets),
    post("/admin/tasks/preview", "page:tasks", previewTasks),
  ],
  notes: { team: { ask: (c) => st(c.db, "SELECT COUNT(*) AS n FROM companions WHERE member_id = ? AND state = 'ask'", c.me.id), say: ({ n }) => (n ? `${n} 位想陪你` : "") } },
  report: { quote: async (b) => quoteOf((await b.settings("quotes")).list, twDay(b.ms)) },
};
