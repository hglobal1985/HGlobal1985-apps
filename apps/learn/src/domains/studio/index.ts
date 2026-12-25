/** 編輯工作室：課程、系列、品牌、區塊、教材（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const studio: Domain = { name: "studio", tables };
