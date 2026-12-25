/** 管理中心：今天、三種身分、設定、修改紀錄（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { type Routes, get, post, put } from "../../kernel/router.ts";
import { audiencePage, saveAudience } from "./audience.ts";
import { logPage } from "./log.ts";
import { findPeople } from "./people.ts";
import { understandSay } from "./say.ts";
import { settingRoutes } from "./settings.ts";
import { tables } from "./tables.ts";
import { today } from "./today.ts";

const routes: Routes = [
  get("/admin/today", "page:today", today),
  get("/admin/audience", "page:audience", audiencePage),
  put("/admin/audience", "page:audience", saveAudience),
  post("/admin/audience/say", "page:audience", understandSay),
  get("/admin/log", "page:log", logPage),
  get("/admin/people", "super", findPeople),
  ...settingRoutes,
];

export const admin: Domain = { name: "admin", routes, tables };
