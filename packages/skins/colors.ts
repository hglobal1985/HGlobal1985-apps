/**
 * 每一款佈景的顏色。一款只要填主色（淺色、深色各一），其他全部由 palette.ts 算出來，那一款在每一個地方就都有樣子（「自動套色」，在 auto/）；
 * 想要更精緻的地方，再到那一款的資料夾自己寫一份蓋過去。
 */
import { type Colors, dark, light } from "../kit/src/theme/tokens.ts";
import type { SkinId } from "../shared/src/festival.ts";
import type { SkinColors } from "./palette.ts";
import { CNY_COLORS } from "./cny/colors.ts";
import { NYE_COLORS } from "./nye/colors.ts";
import { XMAS_COLORS } from "./xmas/colors.ts";
import { SAKURA_COLORS } from "./sakura/colors.ts";
import { CARNATION_COLORS } from "./carnation/colors.ts";
import { KIDS_COLORS } from "./kids/colors.ts";
import { DRAGONBOAT_COLORS } from "./dragonboat/colors.ts";
import { OCEAN_COLORS } from "./ocean/colors.ts";
import { CAMPING_COLORS } from "./camping/colors.ts";
import { MOON_COLORS } from "./moon/colors.ts";
import { NATIONAL_COLORS } from "./national/colors.ts";
import { MAPLE_COLORS } from "./maple/colors.ts";

export type { PlainLook, SkinColors, SkinSeed } from "./palette.ts";
export type OtherSkin = Exclude<SkinId, "classic">;
export const COLORS: Record<OtherSkin, SkinColors> = { xmas: XMAS_COLORS, nye: NYE_COLORS, cny: CNY_COLORS, sakura: SAKURA_COLORS, carnation: CARNATION_COLORS, kids: KIDS_COLORS, dragonboat: DRAGONBOAT_COLORS, ocean: OCEAN_COLORS, camping: CAMPING_COLORS, moon: MOON_COLORS, national: NATIONAL_COLORS, maple: MAPLE_COLORS };
/** 這一款的整套顏色（經典校園是 tokens.ts 寫好的那一份）。 */
export const colorsOf = (id: SkinId): { light: Colors; dark: Colors } => (id === "classic" ? { light, dark } : COLORS[id]);
