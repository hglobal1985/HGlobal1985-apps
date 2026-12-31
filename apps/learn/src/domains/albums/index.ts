/** 相簿、EDM、封面照片（負責：6 走）。相簿只能看；上傳在中心頁、課程頁。 */
import type { Domain } from "../../kernel/domain.ts";
import { del, get, post, put } from "../../kernel/router.ts";
import { addBlockPhoto, addVideo, blockPhotos, orderBlockPhotos, removeBlockPhoto, undoPhoto } from "./blocks.ts";
import { ownClip } from "../media/clip.ts";
import { ownPic } from "../media/pub.ts";
import { openPhoto } from "./shut.ts";
import { tables } from "./tables.ts";
import { dropOldTexts } from "./texts.ts";
import { albumAt, albumCard, albumHome, albumSearch, albumTiles, shotInfo } from "./view.ts";

export const albums: Domain = {
  name: "albums",
  tables,
  routes: [
    get("/albums", "guest", albumHome),
    get("/albums/at", "guest", albumAt),
    get("/albums/search", "guest", albumSearch),
    get("/photos/:id", "guest", shotInfo),
    get("/photos/:id/pic", "guest", async (c) => ownPic(c, (await openPhoto(c)).file_key)),
    get("/photos/:id/clip", "guest", async (c) => ownClip(c, (await openPhoto(c)).video_key ?? "")),
    put("/photos/:id/video", "ready", addVideo),
    get("/blocks/:id/photos", "guest", blockPhotos),
    post("/blocks/:id/photos", "ready", addBlockPhoto),
    put("/blocks/:id/photos/order", "ready", orderBlockPhotos),
    del("/blocks/:id/photos/:pid", "ready", removeBlockPhoto),
  ],
  undos: { "albums.photo": undoPhoto },
  tiles: albumTiles,
  card: albumCard,
  crons: [{ name: "albums.texts", label: "收掉已經沒有圖的文字紀錄", every: "daily@04:10", run: async (j) => void (await dropOldTexts(j)) }],
};
