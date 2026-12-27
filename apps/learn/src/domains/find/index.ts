/** 找課、系列頁、品牌頁、搜尋（負責：6 走）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Domain } from "../../kernel/domain.ts";
import { get, post, put } from "../../kernel/router.ts";
import type { FindPage } from "../../shared.ts";
import { brandPage } from "./brand.ts";
import { cardsPage, cardsTiles, saveCards } from "./cards.ts";
import { gift } from "./gift.ts";
import { headsOf } from "./heads.ts";
import { findPeople } from "./people.ts";
import { hotWords } from "./hot.ts";
import { fillNear } from "./near.ts";
import { findInside } from "./open.ts";
import { pick, picks } from "./pick.ts";
import { searchDeep, searchMore, searchPage, searchPhotos, trySearch } from "./search.ts";
import { seriesPage } from "./series.ts";
import { tables } from "./tables.ts";
import { findTiles } from "./tiles.ts";
import { searchLog, setWords, undos, wordsPage } from "./words.ts";

const findPage = async (c: Ctx): Promise<FindPage> => {
  const [heads, tags, set] = await Promise.all([headsOf(c), hotWords(c), c.settings("search")]);
  return { heads, tags, minutes: set.searchMemoryMinutes };
};

export const find: Domain = {
  name: "find",
  tables,
  tiles: findTiles,
  undos,
  crons: [{ name: "find.near", label: "搜尋「照意思找」的準備", every: "10m", lane: "heavy", guard: true, minutes: 8, run: fillNear }],
  routes: [
    get("/find", "guest", findPage),
    get("/find/in", "guest", findInside),
    get("/find/gift", "guest", gift),
    get("/find/picks", "guest", picks),
    get("/find/pick", "guest", pick),
    get("/find/people", "guest", findPeople),
    get("/search", "guest", searchPage),
    get("/search/more", "guest", searchMore),
    get("/search/deep", "guest", searchDeep),
    get("/search/photos", "guest", searchPhotos),
    get("/series/:id", "guest", seriesPage),
    get("/brands/:id", "guest", brandPage),
    get("/admin/cards", "page:cards", cardsPage),
    put("/admin/cards", "page:cards", saveCards),
    get("/admin/cards/tiles", "page:cards", cardsTiles),
    get("/admin/search-words", "page:search", wordsPage),
    put("/admin/search-words", "page:search", setWords),
    get("/admin/search-log", "page:search", searchLog),
    post("/admin/search/try", "page:search", trySearch),
  ],
};
