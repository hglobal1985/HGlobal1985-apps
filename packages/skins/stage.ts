/**
 * 別款佈景在「伺服器先畫的那一層」長什麼樣子：短影音舞台、其他頁的外框、先畫的首頁、訪客推薦加入會員頁（佈景第⑰樣）。
 * 過節的那幾天才會跟著網頁送出去（apps/learn/src/shell/fest.ts）；要不要穿由 <html data-skin> 決定（apps/app/stage/run/head.ts）。
 * 自己有做的寫在 OWN；沒有的自動套色（auto/stage.ts）。
 */
import { autoStage } from "./auto/stage.ts";
import { COLORS, type OtherSkin, type SkinColors } from "./colors.ts";
import { stripRule } from "./strip.ts";
import { skinVars } from "./vars.ts";
import { STAGE as CNY } from "./cny/stage.ts";
import { STAGE as NYE } from "./nye/stage.ts";
import { homeTree } from "./xmas/home-tree.ts";
import { scenicTree } from "./scenic/spec.ts";
import { STAGE as XMAS } from "./xmas/stage.ts";
import { STAGE as SAKURA } from "./sakura/stage.ts";
import { SPEC as SAKURA_SPEC } from "./sakura/spec.ts";
import { STAGE as CARNATION } from "./carnation/stage.ts";
import { SPEC as CARNATION_SPEC } from "./carnation/spec.ts";
import { STAGE as KIDS } from "./kids/stage.ts";
import { SPEC as KIDS_SPEC } from "./kids/spec.ts";
import { STAGE as DRAGONBOAT } from "./dragonboat/stage.ts";
import { SPEC as DRAGONBOAT_SPEC } from "./dragonboat/spec.ts";
import { STAGE as OCEAN } from "./ocean/stage.ts";
import { SPEC as OCEAN_SPEC } from "./ocean/spec.ts";
import { STAGE as CAMPING } from "./camping/stage.ts";
import { SPEC as CAMPING_SPEC } from "./camping/spec.ts";
import { STAGE as MOON } from "./moon/stage.ts";
import { SPEC as MOON_SPEC } from "./moon/spec.ts";
import { STAGE as NATIONAL } from "./national/stage.ts";
import { SPEC as NATIONAL_SPEC } from "./national/spec.ts";
import { STAGE as MAPLE } from "./maple/stage.ts";
import { SPEC as MAPLE_SPEC } from "./maple/spec.ts";

/** files＝另外存成圖檔的（名字 → 內容）；css 裡用 __名字__ 代表它的網址，打包時換掉。 */
export type StageSkin = { css: string; files: Record<string, string> };
const OWN: Partial<Record<OtherSkin, StageSkin>> = { xmas: XMAS, nye: NYE, cny: CNY, sakura: SAKURA, carnation: CARNATION, kids: KIDS, dragonboat: DRAGONBOAT, ocean: OCEAN, camping: CAMPING, moon: MOON, national: NATIONAL, maple: MAPLE };
export const STAGE_SKINS: Record<string, StageSkin> = Object.fromEntries(
  (Object.keys(COLORS) as OtherSkin[]).map((id) => [id, stageOf(id, COLORS[id], OWN[id])]),
);
/** 整套顏色變數、手機最上面那一條的顏色，每一款都自動接上，不用自己寫。 */
export function stageOf(id: string, x: SkinColors, own: StageSkin = autoStage(id, x)): StageSkin {
  return { ...own, css: skinVars(id, x) + own.css + stripRule(`html[data-skin=${id}]`, { light: x.light.navBar, dark: x.dark.navBar }) };
}
/** 首頁的小樹有自己樣子的：第幾階 → 一張向量圖（class 要叫 xt，那一款的 css 負責把平常的那棵收起來）。 */
export const HOME_TREES: Record<string, (stage: number) => string> = { xmas: homeTree, sakura: scenicTree(SAKURA_SPEC), carnation: scenicTree(CARNATION_SPEC), kids: scenicTree(KIDS_SPEC), dragonboat: scenicTree(DRAGONBOAT_SPEC), ocean: scenicTree(OCEAN_SPEC), camping: scenicTree(CAMPING_SPEC), moon: scenicTree(MOON_SPEC), national: scenicTree(NATIONAL_SPEC), maple: scenicTree(MAPLE_SPEC) } satisfies Partial<Record<OtherSkin, unknown>>;
