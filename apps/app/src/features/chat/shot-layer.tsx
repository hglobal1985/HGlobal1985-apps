/** 選截圖範圍時蓋在訊息上面的那一層（手機 App 版還沒有）。網頁版是 shot-layer.web.tsx。 */
export type ShotLayerProps = { /** 範圍最上面、最下面那兩則；還沒選是 null。 */ ends: readonly [string, string] | null; onTap: (key: string) => void };
export const ShotLayer = (_: ShotLayerProps): null => null;
