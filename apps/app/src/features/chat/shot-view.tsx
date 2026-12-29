/** 截好的圖（手機 App 版還沒有）。網頁版是 shot-view.web.tsx。 */
import type { Drawn } from "./shot-paint.ts";

export type ShotViewProps = { pages: readonly Drawn[]; onClose: () => void };
export const ShotView = (_: ShotViewProps): null => null;
