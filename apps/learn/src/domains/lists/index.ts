/** 我的最愛、我的清單（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { undoBackdrop } from "./backdrops.ts";
import { undos } from "./mine.ts";
import { routes } from "./routes.ts";
import { tables } from "./tables.ts";
import { listAt, listCard } from "./view.ts";

export const lists: Domain = { name: "lists", tables, routes, undos: { ...undos, "lists.backdrop": undoBackdrop }, at: listAt, card: listCard };
