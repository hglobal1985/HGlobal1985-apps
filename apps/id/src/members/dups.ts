/** 像同一個人的兩個帳號：系統只列出來，由杜杜龍決定要不要合起來；說過「不是同一個人」的不再列。 */
import type { Ctx } from "../env.ts";
import { batch, st } from "../lib/db.ts";

export type Why = "name" | "legal" | "number" | "contact";
export const WHY_LABEL: Record<Why, string> = { name: "名字很像", legal: "本名一樣", number: "會員編號一樣", contact: "信箱或電話一樣" };
/** 記一對（編號小的在前）。已經決定過的不動。 */
export const pairWork = (c: Ctx, x: string, y: string, why: Why) => st("INSERT INTO dup_pairs (a, b, why, state, at) VALUES (?, ?, ?, 'waiting', ?) ON CONFLICT (a, b) DO NOTHING", ...(x < y ? [x, y] : [y, x]), why, c.at);
export const dupPair = (c: Ctx, x: string, y: string, why: Why): Promise<unknown> => batch(c.roster, [pairWork(c, x, y, why)]);
