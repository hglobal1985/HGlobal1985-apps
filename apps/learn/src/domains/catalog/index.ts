/** 目錄：全站內容在記憶體裡的樣子、誰看得到、卡片格式（負責：帶頭；內容由「4 編」寫）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const catalog: Domain = { name: "catalog", tables };
export * from "./access.ts";
export * from "./cards.ts";
export { courseAt, slugKey } from "./load.ts";
export type * from "./types.ts";
export * from "./where.ts";
