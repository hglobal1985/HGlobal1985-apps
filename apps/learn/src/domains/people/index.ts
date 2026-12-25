/** 上台的人：名字、照片、認名字（負責：4 編）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const people: Domain = { name: "people", tables };
