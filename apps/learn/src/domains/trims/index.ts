/** 切頭尾：AI 看逐字稿找出開場前、結束後不要的部分，他看過才切（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { routes } from "./routes.ts";
import { undoTrim } from "./store.ts";
import { tables } from "./tables.ts";

export const trims: Domain = { name: "trims", tables, routes, undos: { "trims.set": undoTrim } };
