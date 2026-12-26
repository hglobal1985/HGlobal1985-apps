/** 灑東西的動畫（手機 App 版：先不放）。網頁版是 burst.web.ts。 */
export type Spot = { x: number; y: number };
export type Bit = { svg: string; size: number; color?: string };
export type Burst = { at?: Spot; bits: readonly Bit[]; n?: number; /** 往外噴多遠。 */ reach?: number; /** 噴完往下掉多少。 */ fall?: number; ms?: number };
export const burst = (_o: Burst): void => undefined;
export const rain = (_o: { bits: readonly Bit[]; n?: number; ms?: number }): void => undefined;
export const cross = (_o: { svg: string; w: number; h: number; /** 從上面算下來多高（0～1）。 */ top?: number; ms?: number; delay?: number }): void => undefined;
