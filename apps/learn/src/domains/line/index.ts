/** 官方 LINE：收照片、影片、連結、檔案；綁定；下方選單（負責：5 說）。 */
import type { Domain } from "../../kernel/domain.ts";
import { lineWatches } from "./admin.ts";
import { undoUnbind } from "./bind.ts";
import { holdOne } from "./hold.ts";
import { catchUp, store } from "./inbox.ts";
import { menuTick } from "./menu.ts";
import { compat, routes } from "./routes.ts";
import { cleanLine, sweepInbox } from "./sweep.ts";
import { tables } from "./tables.ts";

export const line: Domain = {
  name: "line", tables, routes, compat, watches: lineWatches, undos: { "line.unbind": undoUnbind },
  jobs: {
    "line.save": { label: "LINE 傳來的大檔存進雲端檔案", lane: "heavy", maxTries: 2, run: async (j, { id }: { id: string }) => void (await store(j, id)) },
    "line.hold": { label: "還沒綁定的人傳來的大檔先保留", lane: "heavy", maxTries: 2, run: (j, { id }: { id: string }) => holdOne(j, id) },
    "line.catchup": { label: "綁好 LINE 以後補存先前傳的", lane: "heavy", maxTries: 3, run: (j, { line }: { line: string }) => catchUp(j, line) },
  },
  crons: [
    { name: "line.inbox", label: "LINE 沒存成的再試", every: "10m", lane: "heavy", run: sweepInbox },
    { name: "line.menu", label: "LINE 下方選單", every: "10m", run: menuTick },
    { name: "line.clean", label: "清掉 LINE 的舊紀錄", every: "daily@04:25", run: cleanLine },
  ],
};
