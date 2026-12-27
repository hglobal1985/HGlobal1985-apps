/**
 * 每一款佈景的顏色。有了名片和這一份，那一款在每一個地方就都有樣子（「自動套色」，在 auto/）；
 * 想要更精緻的地方，再到那一款的資料夾自己寫一份蓋過去。
 */
import type { Colors } from "../kit/src/theme/tokens.ts";
import type { SkinId } from "../shared/src/festival.ts";
import { XMAS_COLORS } from "./xmas/colors.ts";

/** Email、LINE 卡片用的：那兩個地方只能寫死顏色。 */
export type PlainLook = {
  /** 按鈕、標題底色、連結。白字要看得清楚。 */
  main: string;
  /** 主要的字、線、信的底色。 */
  ink: string;
  line: string;
  back: string;
  /** 信最上面那張橫圖。 */
  top?: string;
};
export type SkinColors = {
  /** App 裡和經典校園不一樣的顏色。navBar（主選單，手機、電腦都用它）一定要給。 */
  light: Partial<Colors> & { navBar: string; background: string; border: string };
  dark: Partial<Colors> & { navBar: string; background: string; border: string };
  /** 整頁換底的地方（登入頁、升級中、訪客推薦頁、短影音的四格、首頁小樹卡）：上到下，上面壓白字，要夠深。 */
  sky: readonly [string, string, string];
  /** 上面那幾頁最下面的山坡：遠、近。 */
  hills: readonly [string, string];
  /** 太陽、月亮、小亮點。 */
  spark: string;
  plain: PlainLook;
  /** 圖檔（桌面圖示、分享預覽圖、LINE 選單底圖、信的橫圖）都放進 apps/app/public/skins/<代號>/ 了。沒有就先用平常的圖。 */
  files?: true;
};
export type OtherSkin = Exclude<SkinId, "classic">;
export const COLORS: Record<OtherSkin, SkinColors> = { xmas: XMAS_COLORS };
