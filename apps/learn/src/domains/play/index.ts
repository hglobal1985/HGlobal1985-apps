/** 課程頁、播放、學習時數（負責：2 看）。 */
import type { Domain } from "../../kernel/domain.ts";
import { get, post, put } from "../../kernel/router.ts";
import { captions } from "./captions.ts";
import { myCcStyle, saveCcStyle } from "./cc-style.ts";
import { playInfo, soundFile } from "./info.ts";
import { listenItems, listenMore } from "./listen.ts";
import { hideCourse, openCourse, played } from "./open.ts";
import { coursePage } from "./page.ts";
import { saidHere } from "./said.ts";
import { tables } from "./tables.ts";
import { saveWatch } from "./watch.ts";

export const play: Domain = {
  name: "play",
  // calm：會員中心一時沒回答，課程照樣打得開、播得下去。
  routes: [
    get("/courses/:id", "guest", coursePage, { calm: true }),
    post("/courses/:id/open", "guest", openCourse, { calm: true }),
    post("/courses/:id/hide", "member", hideCourse, { calm: true }),
    get("/courses/:id/said", "guest", saidHere, { calm: true }),
    get("/lessons/:id/play", "guest", playInfo, { calm: true }),
    get("/lessons/:id/sound", "guest", soundFile),
    get("/lessons/:id/captions", "guest", captions, { calm: true }),
    post("/lessons/:id/played", "guest", played, { calm: true }),
    post("/watch", "member", saveWatch, { calm: true }),
    get("/listen", "guest", listenItems, { calm: true }),
    get("/listen/more", "guest", listenMore, { calm: true }),
    get("/me/cc-style", "member", myCcStyle, { calm: true }),
    put("/me/cc-style", "member", saveCcStyle, { calm: true }),
  ],
  tables,
};
