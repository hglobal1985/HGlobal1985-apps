/** 管理中心：今天、三種身分、設定、修改紀錄（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { type Routes, get, post, put } from "../../kernel/router.ts";
import { audiencePage, saveAudience } from "./audience.ts";
import { changeContent } from "./content/change.ts";
import { contentIds, contentPage, lookContent } from "./content/list.ts";
import { logPage } from "./log.ts";
import { oftenPages } from "./often.ts";
import { findPeople } from "./people.ts";
import { picturesPage, savePictures, undoPictures } from "./pictures.ts";
import { understandSay } from "./say.ts";
import { seenTodos, undoSeen } from "./seen.ts";
import { settingRoutes } from "./settings.ts";
import { saveSwitches, switchesPage } from "./switches.ts";
import { tables } from "./tables.ts";
import { saveTerm, termCourses, termsPage, undoTerm } from "./terms.ts";
import { today } from "./today.ts";
import { whyItems, whyPage, whyPeople } from "./why.ts";

const routes: Routes = [
  get("/admin/today", "page:today", today),
  post("/admin/todos/seen", "super", seenTodos),
  get("/admin/audience", "page:audience", audiencePage),
  put("/admin/audience", "page:audience", saveAudience),
  post("/admin/audience/say", "page:audience", understandSay),
  get("/admin/content", "page:library", contentPage),
  get("/admin/content/ids", "page:library", contentIds),
  post("/admin/content/look", "page:library", lookContent),
  post("/admin/content", "page:library", changeContent),
  get("/admin/log", "page:log", logPage),
  get("/admin/people", "super", findPeople),
  get("/admin/often", "page:today", oftenPages),
  get("/admin/pictures", "page:pictures", picturesPage),
  put("/admin/pictures", "page:pictures", savePictures),
  get("/admin/switches", "page:switches", switchesPage),
  put("/admin/switches", "page:switches", saveSwitches),
  get("/admin/terms", "page:terms", termsPage),
  get("/admin/terms/courses", "page:terms", termCourses),
  post("/admin/terms", "page:terms", saveTerm),
  get("/admin/why", "page:why", whyPage),
  get("/admin/why/people", "page:why", whyPeople),
  get("/admin/why/items", "page:why", whyItems),
  ...settingRoutes,
];

export const admin: Domain = { name: "admin", routes, tables, undos: { "admin.pictures": undoPictures, "admin.term": undoTerm, "todo.seen": undoSeen } };
