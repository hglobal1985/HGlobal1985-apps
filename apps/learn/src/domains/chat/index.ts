/** 聊天、群發（負責：5 說）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const chat: Domain = { name: "chat", tables };
