/** 我的收藏、我的清單（負責：6 走）。 */
import { st } from "../../kernel/db.ts";
import type { Domain } from "../../kernel/domain.ts";
import { undoBackdrop } from "./backdrops.ts";
import { undos } from "./mine.ts";
import { routes } from "./routes.ts";
import { tables } from "./tables.ts";
import { listAt, listCard } from "./view.ts";

export const lists: Domain = {
  name: "lists", tables, routes, undos: { ...undos, "lists.backdrop": undoBackdrop }, at: listAt, card: listCard,
  notes: { lists: { ask: (c) => st(c.db, "SELECT (SELECT COUNT(*) FROM lists WHERE member_id = ?1) + EXISTS (SELECT 1 FROM ask_keeps WHERE member_id = ?1) AS n", c.me.id), say: ({ n }) => (n ? `${n} 份` : "") } },
};
