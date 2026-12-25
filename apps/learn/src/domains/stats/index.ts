/** 數據：點閱、使用統計、報表（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const stats: Domain = { name: "stats", tables };
