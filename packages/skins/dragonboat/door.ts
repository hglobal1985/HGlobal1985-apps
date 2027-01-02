/** 會員中心的登入頁：風景款共用的做法（../scenic/door.ts）。 */
import { scenicDoor } from "../scenic/door.ts";
import { DRAGONBOAT_COLORS } from "./colors.ts";
import { SPEC } from "./spec.ts";

export const DOOR = scenicDoor(SPEC, DRAGONBOAT_COLORS);
