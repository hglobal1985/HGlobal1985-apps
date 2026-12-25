/** 雲端檔案（Line 儲存櫃）、Line 雲端頻道（負責：5 說）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const locker: Domain = { name: "locker", tables };
