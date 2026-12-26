/** 檔案的預覽：文件第一頁當封面、每一頁的字、插圖上的字；教材附件、檔案庫、雲端檔案共用一份（負責：4 編）。 */
import { rows } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { get, post } from "../../kernel/router.ts";
import { again, board, runNow } from "./admin.ts";
import { tidyPages, wroteLines } from "./find.ts";
import { make, sweep, tick } from "./make.ts";
import { coverPage } from "./page.ts";
import { tables } from "./tables.ts";
import { fileDoc, fileText, lessonDoc, lessonText } from "./view.ts";

export const previews: Domain = {
  name: "previews",
  tables,
  site: [get("/office/cover", "open", coverPage)],
  routes: [
    get("/docs/file/:id", "guest", fileText),
    get("/docs/file/:id/text.txt", "guest", fileDoc),
    get("/docs/lesson/:id/:file", "guest", lessonText),
    get("/docs/lesson/:id/:file/text.txt", "guest", lessonDoc),
    get("/admin/previews", "page:previews", board),
    post("/admin/previews/run", "page:previews", runNow),
    post("/admin/previews/again", "page:previews", again),
  ],
  jobs: { "preview.make": { label: "做文件的封面和文字", lane: "heavy", maxTries: 3, run: make } },
  crons: [
    { name: "preview.tick", label: "接著做還沒做好的文件封面和文字", every: "10m", run: tick },
    { name: "preview.sweep", label: "整理文件的封面和文字", every: "daily@05:20", run: sweep },
    { name: "preview.find", label: "檢查文件文字的搜尋索引", every: "weekly@0-05:30", run: tidyPages },
  ],
  watches: [
    {
      kind: "previews", group: "error", label: "文件的封面、文字一直做不出來", desc: "檔案傳上來超過一天，系統還沒做好封面或讀好文字，可能是轉檔服務或雲端瀏覽器停了", link: "/admin/previews", gapH: 48, everyH: 6,
      title: (n) => `有 ${n} 份檔案的封面或文字超過一天還沒做好`,
      run: async (b) =>
        (await rows<{ k: string }>(b.db, "SELECT hash AS k FROM previews p WHERE (cover = 0 OR text = 0) AND at < ? AND (EXISTS (SELECT 1 FROM attachments a WHERE a.hash = p.hash) OR EXISTS (SELECT 1 FROM locker_files f WHERE f.hash = p.hash AND f.deleted_at IS NULL)) LIMIT 100", new Date(b.ms - 86_400_000).toISOString())).map((r) => ({ k: r.k, label: "" })),
    },
  ],
  seek: { pages: wroteLines },
};
