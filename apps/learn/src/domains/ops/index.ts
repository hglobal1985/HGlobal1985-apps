/** 網站健康、花費、備份、還原演練（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const ops: Domain = { name: "ops", tables };
