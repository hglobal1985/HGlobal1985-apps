/** 匯入：YouTube、雲端硬碟、乾淨世界、視頻號（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const imports: Domain = { name: "imports", tables };
