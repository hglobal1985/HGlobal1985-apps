/** 通知、推播、Email（負責：5 說）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const notices: Domain = { name: "notices", tables };
