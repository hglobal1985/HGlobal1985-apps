/** 課程檔案下載（檔案庫）：全站的檔案照品牌、分類集中在一起（負責：5 說）。 */
import type { Domain } from "../../kernel/domain.ts";
import { get, post, put } from "../../kernel/router.ts";
import { backTo } from "../locker/files.ts";
import { editTag, logPage, overview, setFine, tagsPage, undoFine, undoTag } from "./admin.ts";
import { askTag, asksPage, decide, tagTodos, tellAsk, undoAsk } from "./asks.ts";
import { depotCard } from "./at.ts";
import { addFiles, addLink, moveTo, newTag, purge, setNote, setSaveWho, setTags, undos } from "./edit.ts";
import { about, files, home, open, tagList } from "./page.ts";
import { nasCover, nasFilms } from "./nas.ts";
import { nasGone, undoGone } from "./nas-gone.ts";
import { nasTodo } from "./nas-trash.ts";
import { tables } from "./tables.ts";
import { tellOwn } from "./tell.ts";

export const depot: Domain = {
  name: "depot",
  tables,
  routes: [
    get("/depot", "guest", home),
    get("/depot/files", "guest", files),
    post("/depot/files/:id/open", "guest", open, { calm: true }),
    // ── 整理（改名、換內容、誰看得到、刪除、資料夾用 /locker/… 帶 owner: "depot"） ──
    get("/depot/files/:id", "page:files", about),
    put("/depot/files/:id", "page:files", setNote),
    post("/depot/files/:id/versions/:v", "page:files", backTo),
    post("/depot/files", "page:files", addFiles),
    post("/depot/links", "page:files", addLink),
    post("/depot/move", "page:files", moveTo),
    post("/depot/save", "page:files", setSaveWho),
    post("/depot/purge", "page:files", purge),
    get("/depot/tags", "page:files", tagList),
    post("/depot/tags", "page:files", setTags),
    post("/depot/tags/new", "page:files", newTag),
    post("/depot/tags/ask", "page:files", askTag),
    // ── NAS 的小程式送來的（apps/nas，用簽名認，不用登入） ──
    post("/depot/nas", "open", nasFilms),
    post("/depot/nas/gone", "open", nasGone),
    post("/depot/nas/todo", "open", nasTodo),
    put("/depot/nas/:id/cover", "open", nasCover),
    // ── 後台 ──
    get("/admin/depot", "page:files", overview),
    post("/admin/depot/fine", "page:files", setFine),
    get("/admin/depot/log", "page:files", logPage),
    get("/admin/depot/tags", "page:files", tagsPage),
    put("/admin/depot/tags/:no", "page:files", editTag),
    get("/admin/depot/asks", "page:files", asksPage),
    post("/admin/depot/asks/:id", "page:files", decide),
  ],
  card: depotCard,
  todos: [tagTodos],
  undos: { ...undos, "depot.ask": undoAsk, "depot.tag": undoTag, "depot.fine": undoFine, "depot.gone": undoGone },
  jobs: {
    "depot.tell": { label: "通知訂閱標籤的人：有新檔案", lane: "fast", maxTries: 3, run: tellOwn },
    "depot.asked": { label: "告訴申請標籤的人結果", lane: "fast", maxTries: 5, run: tellAsk },
  },
};
