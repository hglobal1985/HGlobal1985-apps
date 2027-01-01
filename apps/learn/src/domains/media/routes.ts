import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { type Routes, get, post } from "../../kernel/router.ts";
import { bump } from "../../kernel/versions.ts";
import { playSmall } from "./clip.ts";
import { openAttachment, saveLesson } from "./dl.ts";
import { type Folder } from "./keys.ts";
import { type PicKind, type SavedImage, saveImage } from "./store.ts";

/** 編輯工作室上傳的圖放哪裡、照哪一種規格壓。別區（相簿、中心…）在自己的網址裡叫 saveImage。 */
const PLACES: Record<string, { folder: Folder; kind: PicKind }> = {
  cover: { folder: "cover", kind: "cover" },
  edm: { folder: "edm", kind: "edm" },
  lesson: { folder: "lesson", kind: "cover" },
  series: { folder: "series", kind: "edm" },
  logo: { folder: "brand", kind: "logo" },
  brand: { folder: "brand", kind: "cover" },
  person: { folder: "lesson", kind: "photo" },
};
async function upload(c: Ctx): Promise<SavedImage> {
  const p = Object.hasOwn(PLACES, c.params.place!) ? PLACES[c.params.place!]! : fail(404, "not_found", "找不到這個網址");
  // 能編課程的人，加上自己上台分享過的人（換自己那一堂的封面、自己的人物照）。
  if (!(await c.reach()).any && !(await c.catalog()).speakers.has(c.me.id)) return fail(403, "forbidden", "你沒有上傳圖片的權限");
  const image = await saveImage(c, await c.bytes(25), { ...p, id: c.q("for") ?? c.me.id, by: c.me.id });
  // 海報的寬高先記好：輪播才知道要幾張並排，不用等十分鐘一次的補量。
  if (p.kind === "edm" && image.width && image.height) await write(c.db, [st(c.db, "INSERT OR REPLACE INTO art_shapes (image, shape) VALUES (?, ?)", image.key, image.width / image.height), bump(c.db, "centers")]);
  return image;
}

export const routes: Routes = [
  /** 上傳一張圖：內容就是圖檔本身。 */
  post("/images/:place", "member", upload),
  /** 打開教材的檔案：{ play: true }＝在畫面裡看或播；不給＝下載。 */
  post("/materials/:id/open", "guest", openAttachment, { calm: true }),
  /** 放在附件的影片、聲音：下載原始檔。 */
  post("/lessons/:id/save", "guest", saveLesson, { calm: true }),
  get("/media/clip", "open", (c) => playSmall(c, /^clip\/[\w-]+\/[\w.-]+$/)),
];
