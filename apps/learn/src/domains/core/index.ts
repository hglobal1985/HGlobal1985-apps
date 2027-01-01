/** 地基自己的資料表和每天的整理（負責：帶頭）。 */
import { iso } from "../../shared.ts";
import { st, write } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { get, post } from "../../kernel/router.ts";
import { undoSetting } from "../../kernel/setting.ts";
import { skinsNow } from "./festivals.ts";
import { uploadMusic } from "./music.ts";
import { testFile, testPage } from "./sound-test.ts";
import { tables } from "./tables.ts";

const daysAgo = (n: number): string => iso(Date.now() - n * 86_400_000);
export const core: Domain = {
  name: "core",
  tables,
  routes: [post("/admin/music/files", "page:music", uploadMusic), get("/skins/now", "open", skinsNow), get("/sound-test", "member", testPage), get("/sound-test/file", "member", testFile)],
  undos: { setting: undoSetting },
  crons: [
    {
      name: "core.sweep",
      label: "清掉過期的紀錄",
      every: "daily@04:20",
      run: async (j) => {
        const old = [st(j.db, "DELETE FROM merge_rows WHERE at < ?", daysAgo(30))];
        const n = await write(j.db, [
          ...old,
          st(j.db, "DELETE FROM undo WHERE until < ?", daysAgo(7)),
          st(j.db, "DELETE FROM jobs WHERE status = 'done' AND run_at < ?", daysAgo(3)),
          st(j.db, "DELETE FROM jobs WHERE status = 'fail' AND run_at < ?", daysAgo(30)),
          st(j.db, "DELETE FROM errors WHERE day < ?", daysAgo(60).slice(0, 10)),
        ]);
        for (const db of [j.watch, j.chat]) n.push(...(await write(db, [st(db, "DELETE FROM merge_rows WHERE at < ?", daysAgo(30))])));
        return { note: `清掉 ${n.reduce((a, b) => a + b, 0)} 筆` };
      },
    },
  ],
};
