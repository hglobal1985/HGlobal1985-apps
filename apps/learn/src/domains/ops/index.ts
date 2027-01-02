/** 網站健康、上線的版本、花費、儲存空間、備份、還原演練（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { get, post, put } from "../../kernel/router.ts";
import { afterMove, answerBig, bigTodo, leftTodo, markLeft, oldShot, oldSite, undoLeft } from "./after.ts";
import { agreeGone } from "../depot/nas-gone.ts";
import { appsRound, nasPage, nasWatches, syncNow } from "./nas.ts";
import { drillJob, startDrill } from "./backup/drill.ts";
import { back, gone } from "./backup/gone.ts";
import { makeBackup, startBackup } from "./backup/make.ts";
import { backupCheck, backupDetail, backupDiff, backupNow, backupsPage, drillCheck, membersCheck, drillId, drillNow, startRestore, todayId } from "./backup/page.ts";
import { restoreJob } from "./backup/restore.ts";
import { calm, scrubJob, startScrub } from "./backup/scrub.ts";
import { costCheck, costPage, costWatches, noteCost, noteMux, pausedTodo, resumeApp, setBillDay, setKey, undoBillDay } from "./cost.ts";
import { markError } from "./errors.ts";
import { healthPage } from "./health.ts";
import { loginCheck, loginWatch } from "./logins.ts";
import { enterPreview, leavePreview } from "./preview.ts";
import { backTo, undoRelease, versionsPage, watchRelease } from "./release.ts";
import { postSpeed } from "./speed.ts";
import { askCount, countFiles, countNow, storagePage } from "./storage.ts";
import { sweepOps } from "./sweep.ts";
import { tables } from "./tables.ts";
import { watches } from "./watches.ts";
import { fixJobs, runNow, undoJobs } from "./work.ts";

/** 健康看板上，由各個檔案自己算的燈。 */
const LAMPS = [
  { key: "login", label: "登入", ask: loginCheck },
  { key: "cost", label: "雲端花費", ask: costCheck },
  { key: "backup", label: "每天備份", ask: backupCheck },
  { key: "backup-id", label: "會員資料每天備份", ask: membersCheck },
  { key: "drill", label: "每月還原演練", ask: drillCheck },
];
export const ops: Domain = {
  name: "ops",
  tables,
  routes: [
    post("/speed", "open", postSpeed),
    get("/admin/health", "page:health", (c) => healthPage(c, LAMPS)),
    post("/admin/health/errors/:sig", "page:health", markError),
    post("/admin/health/jobs/:kind", "page:health", fixJobs),
    post("/admin/health/crons/:name", "page:health", runNow),
    get("/admin/cost", "page:cost", costPage),
    post("/admin/cost/resume", "page:cost", resumeApp),
    put("/admin/cost/day", "page:cost", setBillDay),
    put("/admin/cost/key", "page:cost", setKey),
    get("/admin/backups", "page:backups", backupsPage),
    post("/admin/backups", "page:backups", backupNow),
    post("/admin/backups/drill", "page:backups", drillNow),
    get("/admin/backups/:id", "page:backups", backupDetail),
    get("/admin/backups/:id/diff", "page:backups", backupDiff),
    post("/admin/backups/:id/restore", "page:backups", startRestore),
    get("/admin/storage", "page:storage", storagePage),
    post("/admin/storage", "page:storage", countNow),
    get("/admin/nas", "page:nas", nasPage),
    post("/admin/nas/sync", "page:nas", syncNow),
    post("/admin/nas/gone", "page:nas", agreeGone),
    get("/admin/after", "page:after", afterMove),
    get("/admin/after/old", "page:after", oldSite),
    get("/admin/after/old/:file", "page:after", oldShot),
    post("/admin/after/left", "page:after", markLeft),
    post("/admin/after/big", "page:after", answerBig),
    get("/admin/versions", "page:versions", versionsPage),
    post("/admin/versions/:id/back", "page:versions", backTo),
  ],
  site: [get("/preview", "open", enterPreview), get("/preview/off", "open", leavePreview)],
  jobs: {
    "ops.backup": { label: "備份全部資料", lane: "heavy", maxTries: 4, run: calm(makeBackup) },
    "ops.restore": { label: "把備份放回去", lane: "heavy", maxTries: 4, run: calm(restoreJob) },
    "ops.storage": { label: "數一次檔案空間", lane: "heavy", maxTries: 3, run: countFiles },
    "ops.drill": { label: "演練還原", lane: "heavy", maxTries: 3, run: calm(drillJob) },
    "ops.scrub": { label: "把刪除帳號的人從舊備份拿掉", lane: "heavy", maxTries: 4, run: scrubJob },
  },
  crons: [
    { name: "ops.backup", label: "每天備份全部資料", every: "daily@03:12", run: (j) => startBackup(j, todayId()).then(() => ({ note: "開始備份" })) },
    { name: "ops.drill", label: "每月拿備份真的還原一次", every: "monthly@1-05:10", run: (j) => startDrill(j, drillId(j.ms)).then((id) => ({ note: id ? `拿 ${id} 的備份演練` : "還沒有備份" })) },
    { name: "ops.scrub", label: "刪除帳號滿 21 天，舊備份裡也拿掉", every: "daily@05:36", run: (j) => startScrub(j).then((note) => ({ note })) },
    { name: "ops.apps", label: "看每一款 App 好不好", every: "5m", run: appsRound },
    { name: "ops.release", label: "新版上線後盯著看", every: "1m", run: watchRelease },
    { name: "ops.cost", label: "記下雲端用了多少", every: "1h", run: noteCost },
    { name: "ops.mux", label: "記下影片播了幾分鐘", every: "daily@08:40", run: noteMux },
    { name: "ops.storage", label: "數一次檔案空間", every: "daily@03:46", run: (j) => askCount(j).then(() => ({ note: "開始數" })) },
    { name: "ops.sweep", label: "清掉過期的後台紀錄", every: "daily@04:40", run: sweepOps },
  ],
  undos: { "ops.jobs": undoJobs, "ops.release": undoRelease, "ops.billday": undoBillDay, "ops.left": undoLeft },
  todos: [pausedTodo, leftTodo, bigTodo],
  gone, back,
  watches: [...watches, ...nasWatches, loginWatch, ...costWatches],
};
