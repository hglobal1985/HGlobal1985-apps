/** 數據：誰來過、打開哪一頁、全站統計（負責：3 後台）。 */
import { st, write } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import type { Job } from "../../kernel/jobs.ts";
import { get, post } from "../../kernel/router.ts";
import { daysAgo } from "../../shared.ts";
import { rollStats } from "./numbers.ts";
import { addOwn, dropOwn, ownPage, undoOwn } from "./own.ts";
import { statsPage } from "./page.ts";
import { tables } from "./tables.ts";
import { topPage } from "./top.ts";
import { track } from "./track.ts";
import { learnBoard, learnPeople } from "./window.ts";

/** 打開過哪些頁留 90 天；「那天有來」留 400 天（和前一段時間比、每月學習報告用）。 */
async function sweep(j: Job): Promise<{ note: string }> {
  const n = await write(j.events, [
    // 只看剛過期的那一個月：更舊的已經清過了，只剩「有來」。
    st(j.events, "DELETE FROM views WHERE day >= ? AND day < ? AND page <> 'open'", daysAgo(120, j.ms), daysAgo(90, j.ms)),
    st(j.events, "DELETE FROM views WHERE day < ?", daysAgo(400, j.ms)),
    st(j.events, "DELETE FROM own_devices WHERE fixed = 0 AND at < ?", daysAgo(30, j.ms)),
  ]);
  return { note: `清掉 ${n.reduce((a, b) => a + b, 0)} 筆` };
}
export const stats: Domain = {
  name: "stats",
  tables,
  routes: [
    post("/track", "guest", track, { calm: true }),
    get("/admin/stats", "page:stats", statsPage),
    get("/admin/stats/top", "page:stats", topPage),
    get("/admin/stats/own", "super", ownPage),
    post("/admin/stats/own", "super", addOwn),
    post("/admin/stats/own/off", "super", dropOwn),
    // 給自己的其他 App 讀的（只走內部連線）。
    post("/learning/people", "internal", learnPeople),
    get("/learning/boards/:board", "internal", learnBoard),
  ],
  crons: [
    { name: "stats.roll", label: "算好昨天的全站統計", every: "daily@00:20", run: rollStats },
    { name: "stats.sweep", label: "清掉過期的瀏覽紀錄", every: "daily@04:20", run: sweep },
  ],
  undos: { "stats.own": undoOwn },
};
