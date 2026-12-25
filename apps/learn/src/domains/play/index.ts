/** 課程頁、播放、進度、字幕、學習時數（負責：2 看）。 */
import type { Domain } from "../../kernel/domain.ts";
import { tables } from "./tables.ts";

export const play: Domain = { name: "play", tables };
