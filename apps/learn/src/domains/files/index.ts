/** 檔案總管（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const files: Domain = { name: "files", tables };
