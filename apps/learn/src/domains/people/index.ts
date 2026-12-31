/** 人物：個人頁、大頭照和人物照、後台「上台的人」。負責：帶頭。 */
import type { Domain } from "../../kernel/domain.ts";
import { run } from "../../kernel/db.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { speakerEdit, speakerLink, speakerList, speakerMerge, speakerSkip, undoEdit, undoLink, undoMerge } from "./admin.ts";
import { faceGroups } from "./faces.ts";
import { personCard, personPage } from "./page.ts";
import { photoDrop, photoHide, photoList, photoPic, photoSave, undoPhoto } from "./photos.ts";
import { checkAvatars } from "./plain.ts";
import { tables } from "./tables.ts";
import { speakerTodo } from "./todo.ts";

export const people: Domain = {
  name: "people",
  tables,
  card: personCard,
  todos: [speakerTodo],
  crons: [{ name: "people.avatars", label: "看大頭照是不是自動產生的", every: "10m", minutes: 5, run: checkAvatars }],
  routes: [
    get("/faces", "guest", faceGroups),
    get("/people/:id", "guest", personPage),
    get("/people/:id/photos", "member", photoList),
    put("/people/:id/photos", "member", photoSave),
    put("/people/:id/photos/:photo", "member", photoHide),
    /** 不公開的那一張：只有管理照片的人拿得到。?whole=1＝整張。 */
    get("/people/:id/photos/:photo/pic", "member", photoPic),
    del("/people/:id/photos/:photo", "member", photoDrop),
    get("/admin/speakers", "page:speakers", speakerList),
    put("/admin/speakers/:id", "page:speakers", speakerEdit),
    put("/admin/speakers/:id/member", "page:speakers", speakerLink),
    post("/admin/speakers/:id/skip", "page:speakers", speakerSkip),
    post("/admin/speakers/:id/merge", "page:speakers", speakerMerge),
  ],
  undos: { "people.photo": undoPhoto, "people.edit": undoEdit, "people.link": undoLink, "people.merge": undoMerge },
  // 人名簿上的人被認成會員（他自己接回來，或在後台合併）：上台的那一位跟著認。拆回時還原。
  merged: async (b, from, to) => void (await run(b.db, "UPDATE people SET member_id = ? WHERE id = ? AND member_id IS NULL", to, from)),
  split: async (b, from, to) => void (await run(b.db, "UPDATE people SET member_id = NULL WHERE id = ? AND member_id = ?", from, to)),
};
