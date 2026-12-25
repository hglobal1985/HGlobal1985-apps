/** 找課、系列頁、品牌頁、搜尋（負責：6 走）。 */
import type { Ctx } from "../../kernel/ctx.ts";
import type { Domain } from "../../kernel/domain.ts";
import { get } from "../../kernel/router.ts";
import type { FindPage } from "../../shared.ts";
import { brandPage } from "./brand.ts";
import { headsOf } from "./heads.ts";
import { pick, picks } from "./pick.ts";
import { seriesPage } from "./series.ts";
import { tables } from "./tables.ts";
import { findTiles } from "./tiles.ts";

const findPage = async (c: Ctx): Promise<FindPage> => ({ heads: await headsOf(c), tags: [] });

export const find: Domain = {
  name: "find",
  tables,
  tiles: findTiles,
  routes: [get("/find", "guest", findPage), get("/find/picks", "guest", picks), get("/find/pick", "guest", pick), get("/series/:id", "guest", seriesPage), get("/brands/:id", "guest", brandPage)],
};
