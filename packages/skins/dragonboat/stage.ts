/** 伺服器先畫的那一層：風景款共用的做法（../scenic/stage.ts）。 */
import { scenicStage } from "../scenic/stage.ts";
import { DRAGONBOAT_COLORS } from "./colors.ts";
import { SPEC } from "./spec.ts";

export const STAGE = scenicStage(SPEC, DRAGONBOAT_COLORS);
