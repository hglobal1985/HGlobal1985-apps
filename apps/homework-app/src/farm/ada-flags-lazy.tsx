/**
 * 國旗元件「用到才下載」（2026-12-04 架構健康檢查）：國旗圖案資料（ada-flag-svgs.ts，61 國約 850 KB）原本一開網頁就跟著主程式下載，
 * 現在交誼廳畫出國旗時才另外下載（國旗本來就比場景晚一格出現）。交誼廳一律從這裡拿國旗元件，不要直接 import ada-flags／ada-flag-bunting。
 */
import { lazy, Suspense, type ComponentProps } from "react";

const load = () => import("./ada-flags-all");

const FlagDepthL = lazy(() => load().then((m) => ({ default: m.FlagDepth })));
const FlagBuntingL = lazy(() => load().then((m) => ({ default: m.FlagBunting })));
const CountryLabelL = lazy(() => load().then((m) => ({ default: m.CountryLabel })));

export const FlagDepth = (p: ComponentProps<typeof import("./ada-flags").FlagDepth>) => (
  <Suspense fallback={null}>
    <FlagDepthL {...p} />
  </Suspense>
);
export const FlagBunting = (p: ComponentProps<typeof import("./ada-flag-bunting").FlagBunting>) => (
  <Suspense fallback={null}>
    <FlagBuntingL {...p} />
  </Suspense>
);
export const CountryLabel = (p: ComponentProps<typeof import("./ada-flag-bunting").CountryLabel>) => (
  <Suspense fallback={null}>
    <CountryLabelL {...p} />
  </Suspense>
);
