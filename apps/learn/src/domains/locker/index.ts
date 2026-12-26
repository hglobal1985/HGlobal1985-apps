/** 雲端檔案（以前叫 Line 儲存櫃）、Line雲端頻道（負責：5 說）。 */
import { st } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { sizeText } from "../../shared.ts";
import { undoQuota } from "./admin.ts";
import { lockerAt, lockerCard } from "./at.ts";
import { clean, lockerWatches } from "./clean.ts";
import { undoEdit, undoPublish } from "./files.ts";
import { fill, fillLeft } from "./fill.ts";
import { undoFolder } from "./folders.ts";
import { grab } from "./grab.ts";
import { undoBin, undoLevel, undoMove } from "./many.ts";
import { gone, merged } from "./merge.ts";
import { compat, routes } from "./routes.ts";
import { tables } from "./tables.ts";
import { tell } from "./tell.ts";
import { lockerTiles } from "./tiles.ts";

export const locker: Domain = {
  name: "locker", tables, routes, compat, at: lockerAt, card: lockerCard, tiles: lockerTiles, watches: lockerWatches, merged, gone,
  notes: { space: { ask: (c) => st(c.db, "SELECT COALESCE(SUM(bytes), 0) AS n FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL", c.me.id), say: ({ n }) => (n ? sizeText(n) : "") } },
  jobs: {
    "locker.fill": { label: "雲端檔案補資料（照片壓小、縮圖、長度、連結標題）", lane: "heavy", maxTries: 3, run: fill },
    "locker.grab": { label: "視頻號連結下載成影片", lane: "fast", maxTries: 3, minutes: 14, run: grab },
    "locker.tell": { label: "通知訂閱的人：有新的檔案", lane: "fast", maxTries: 3, run: tell },
  },
  crons: [
    { name: "locker.fill", label: "雲端檔案還沒補完的再補", every: "10m", lane: "heavy", run: fillLeft },
    { name: "locker.clean", label: "清掉回收桶裡滿 30 天的檔案", every: "daily@04:35", run: clean },
  ],
  undos: {
    "locker.edit": undoEdit, "locker.publish": undoPublish, "locker.level": undoLevel, "locker.move": undoMove, "locker.bin": undoBin, "locker.folder": undoFolder, "locker.quota": undoQuota,
  },
};
