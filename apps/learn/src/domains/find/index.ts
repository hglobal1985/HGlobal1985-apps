/** 找課、系列頁、品牌頁、搜尋（負責：6 走）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Domain } from "../../kernel/domain.ts";
import { get, put } from "../../kernel/router.ts";
import type { FindPage } from "../../shared.ts";
import { brandPage } from "./brand.ts";
import { headsOf } from "./heads.ts";
import { findPeople } from "./people.ts";
import { pick, picks } from "./pick.ts";
import { searchDeep, searchMore, searchPage } from "./search.ts";
import { seriesPage } from "./series.ts";
import { tables } from "./tables.ts";
import { findTiles } from "./tiles.ts";
import { searchLog, setWords, undos, wordsPage } from "./words.ts";

const findPage = async (c: Ctx): Promise<FindPage> => {
  const [heads, set] = await Promise.all([headsOf(c), c.settings("search")]);
  return { heads, tags: set.tags };
};

export const find: Domain = {
  name: "find",
  tables,
  tiles: findTiles,
  undos,
  routes: [
    get("/find", "guest", findPage),
    get("/find/picks", "guest", picks),
    get("/find/pick", "guest", pick),
    get("/find/people", "guest", findPeople),
    get("/search", "guest", searchPage),
    get("/search/more", "guest", searchMore),
    get("/search/deep", "guest", searchDeep),
    get("/series/:id", "guest", seriesPage),
    get("/brands/:id", "guest", brandPage),
    get("/admin/search-words", "page:search", wordsPage),
    put("/admin/search-words", "page:search", setWords),
    get("/admin/search-log", "page:search", searchLog),
  ],
};
