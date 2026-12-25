/** 網站健康、上線的版本、花費、備份、還原演練（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { get, post, put } from "../../kernel/router.ts";
import { checkApps } from "./apps.ts";
import { costCheck, costPage, costWatches, noteCost, noteMux, pausedTodo, resumeApp, setBillDay, setKey, undoBillDay } from "./cost.ts";
import { markError } from "./errors.ts";
import { healthPage } from "./health.ts";
import { enterPreview, leavePreview } from "./preview.ts";
import { backTo, undoRelease, versionsPage, watchRelease } from "./release.ts";
import { postSpeed } from "./speed.ts";
import { sweepOps } from "./sweep.ts";
import { tables } from "./tables.ts";
import { watches } from "./watches.ts";
import { fixJobs, runNow, undoJobs } from "./work.ts";

export const ops: Domain = {
  name: "ops",
  tables,
  routes: [
    post("/speed", "open", postSpeed),
    get("/admin/health", "page:health", (c) => healthPage(c, [{ key: "cost", label: "雲端花費", ask: costCheck }])),
    post("/admin/health/errors/:sig", "page:health", markError),
    post("/admin/health/jobs/:kind", "page:health", fixJobs),
    post("/admin/health/crons/:name", "page:health", runNow),
    get("/admin/cost", "page:cost", costPage),
    post("/admin/cost/resume", "page:cost", resumeApp),
    put("/admin/cost/day", "page:cost", setBillDay),
    put("/admin/cost/key", "page:cost", setKey),
    get("/admin/versions", "page:versions", versionsPage),
    post("/admin/versions/:id/back", "page:versions", backTo),
  ],
  site: [get("/preview", "open", enterPreview), get("/preview/off", "open", leavePreview)],
  crons: [
    { name: "ops.apps", label: "看每一款 App 好不好", every: "5m", run: checkApps },
    { name: "ops.release", label: "新版上線後盯著看", every: "1m", run: watchRelease },
    { name: "ops.cost", label: "記下雲端用了多少", every: "1h", run: noteCost },
    { name: "ops.mux", label: "記下影片播了幾分鐘", every: "daily@08:40", run: noteMux },
    { name: "ops.sweep", label: "清掉過期的後台紀錄", every: "daily@04:40", run: sweepOps },
  ],
  undos: { "ops.jobs": undoJobs, "ops.release": undoRelease, "ops.billday": undoBillDay },
  todos: [pausedTodo],
  watches: [...watches, ...costWatches],
};
