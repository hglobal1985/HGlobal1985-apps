/** 食譜（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const recipes: Domain = { name: "recipes", tables };
