import { type Routes, get, post } from "../../kernel/router.ts";
import { agreeGone } from "../depot/nas-gone.ts";
import { takeEvents } from "./events.ts";
import { reelsFeed } from "./feed.ts";
import { filmsPage, moveFilms } from "./film-desk.ts";
import { frameImage, prepareFrame } from "./frames.ts";
import { reelCaptions } from "./open.ts";
import { answerTip, neverPage, statsPage, weighLesson } from "./stats.ts";
import { topicCount } from "./topics.ts";

export const routes: Routes = [
  get("/reels/feed", "guest", reelsFeed),
  get("/reels/captions/:id", "guest", reelCaptions, { calm: true }),
  post("/reels/events", "guest", takeEvents, { calm: true }),
  post("/reels/frame", "guest", prepareFrame, { calm: true }),
  get("/admin/reel-films", "super", filmsPage),
  post("/admin/reel-films", "super", moveFilms),
  post("/admin/reel-films/gone", "super", agreeGone),
  get("/admin/reel-topics", "super", topicCount),
  get("/admin/reels-stats", "super", statsPage),
  get("/admin/reels-stats/never", "super", neverPage),
  post("/admin/reels-stats/tip", "super", answerTip),
  post("/admin/reels-stats/weight", "super", weighLesson),
];
/** 已經分享出去的預覽圖網址：不能換。 */
export const compat: Routes = [get("/reels/frame", "open", frameImage)];
