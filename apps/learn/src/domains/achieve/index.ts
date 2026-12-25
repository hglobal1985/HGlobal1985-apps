/** 學習成就、徽章、排行榜、中心一起種的樹（負責：6 走）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";
import { check } from "./uses.ts";

export const achieve: Domain = { name: "achieve", tables, jobs: { "achieve.check": { label: "看有沒有新的徽章", lane: "fast", maxTries: 3, run: check } } };
