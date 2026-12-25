/** 相簿、EDM、封面照片（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const albums: Domain = { name: "albums", tables };
