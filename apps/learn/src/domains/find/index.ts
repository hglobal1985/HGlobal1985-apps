/** 找課、搜尋、影片裡找一句話（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";
import { findTiles } from "./tiles.ts";

export const find: Domain = { name: "find", tables, tiles: findTiles };
