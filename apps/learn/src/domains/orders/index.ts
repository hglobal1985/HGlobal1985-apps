/** 報名、審核、名單、這一堂的幫手（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const orders: Domain = { name: "orders", tables };
