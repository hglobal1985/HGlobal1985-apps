/** 短影音：排什麼、開場短影音、分享網址、行為紀錄、成效（負責：2 看）。 */
import type { Domain } from "../../kernel/domain.ts";
import { cleanReels } from "./events.ts";
import { undoFilms } from "./film-desk.ts";
import { cardOfReel } from "./open.ts";
import { reelReport } from "./report.ts";
import { compat, routes } from "./routes.ts";
import { smoothWatch } from "./smooth.ts";
import { tables } from "./tables.ts";

export const reels: Domain = { name: "reels", routes, compat, tables, card: cardOfReel, crons: [cleanReels], report: reelReport, watches: [smoothWatch], undos: { "reels.films": undoFilms } };
/** 給後台「四種身分」頁的格子：平常每 100 支，每一支影片出現幾次。 */
export { isReel, usualOf } from "./pool.ts";
export { type Clip, clipsOf } from "./clips.ts";
