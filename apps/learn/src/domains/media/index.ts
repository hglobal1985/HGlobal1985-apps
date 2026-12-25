/** 圖片、影片、縮圖、封面、相片（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const media: Domain = { name: "media", tables };
