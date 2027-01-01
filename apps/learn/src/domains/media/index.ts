/** 圖片、影片、縮圖、封面、相片（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { run } from "../../kernel/db.ts";
import type { Job } from "../../kernel/jobs.ts";
import { iso } from "../../shared.ts";
import { compat } from "./compat.ts";
import { shootFrame, sweepFrames } from "./frames.ts";
import { fillSizes } from "./drive.ts";
import { routes as library, undos as libraryUndos } from "./library.ts";
import { routes as openers, sweepOpeners, undos } from "./openers.ts";
import { routes } from "./routes.ts";
import { muxRoutes } from "./mux-admin.ts";
import { pickRoutes } from "./pick-admin.ts";
import { pickJob, sweepPicks, tickPicks } from "./pick.ts";
import { shrinkRoutes, shrinkSome } from "./shrink.ts";
import { stillRoutes } from "./still-admin.ts";
import { dueStills, oneStill } from "./stills.ts";
import { purgeTrash, sweepNew } from "./store.ts";
import { tables } from "./tables.ts";

export const media: Domain = {
  name: "media",
  routes: [...routes, ...openers, ...library, ...pickRoutes, ...stillRoutes, ...muxRoutes, ...shrinkRoutes],
  compat,
  tables,
  undos: { ...undos, ...libraryUndos },
  jobs: {
    "media.still": { label: "抓影片的封面畫面", lane: "heavy", maxTries: 1, minutes: 3, run: oneStill },
    "media.frame": { label: "抓編輯的人指定的那一格畫面", lane: "heavy", maxTries: 1, minutes: 3, run: shootFrame },
    "media.shrink": { label: "舊照片重新壓縮", lane: "heavy", maxTries: 3, minutes: 5, run: shrinkSome },
    "media.sizes": { label: "問 Google 雲端的檔案多大", lane: "heavy", maxTries: 1, minutes: 5, run: fillSizes },
    "media.pick": { label: "請 AI 挑影片封面", lane: "heavy", maxTries: 1, minutes: 10, run: pickJob },
  },
  crons: [
    { name: "media.stills", label: "補抓影片的封面畫面", every: "10m", lane: "heavy", guard: true, minutes: 7, run: dueStills },
    { name: "media.picks", label: "請 AI 挑新影片的封面", every: "10m", lane: "heavy", guard: true, minutes: 10, run: tickPicks },
    { name: "media.sizes", label: "補上 Google 雲端檔案的大小", every: "1h", minutes: 5, lane: "heavy", run: fillSizes },
    { name: "media.picks-old", label: "清掉已刪除影片的候選封面", every: "daily@04:15", run: sweepPicks },
    { name: "media.frames", label: "清掉舊的指定畫面紀錄", every: "daily@03:10", run: sweepFrames },
    { name: "media.sweep", label: "收走沒用到的圖", every: "daily@03:20", run: sweepNew },
    { name: "media.openers", label: "收走沒有大卡的開場短影音", every: "daily@03:30", run: sweepOpeners },
    { name: "media.trash", label: "清圖片和檔案的回收桶", every: "daily@03:40", run: purgeTrash },
    { name: "media.tickets", label: "清過期的下載連結", every: "daily@03:50", run: async (j: Job) => ({ note: `清掉 ${await run(j.db, "DELETE FROM download_tickets WHERE until < ?", iso(j.ms - 86_400_000))} 筆` }) },
  ],
};
