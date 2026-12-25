/** 徽章的條件表（不多，放在記憶體裡；改了要 bump("settings")）。 */
import type { Base } from "../../kernel/base.ts";
import { rows } from "../../kernel/db.ts";
import type { BadgeRule } from "../../shared.ts";

export type BadgeRow = BadgeRule & { active: number; pos: number; created_at: string };
export const badgeRows = (b: Base): Promise<BadgeRow[]> => b.snapshot("badges", ["settings"], () => rows<BadgeRow>(b.db, "SELECT * FROM badges ORDER BY pos, created_at"));
/** 還在發的。 */
export const badgeBook = async (b: Base): Promise<BadgeRow[]> => (await badgeRows(b)).filter((x) => x.active === 1);
