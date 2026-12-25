/** 管理中心：今天、三種身分、設定、復原紀錄（負責：3 後台）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const admin: Domain = { name: "admin", tables };
