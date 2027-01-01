/** 在指定的位置放一朵煙火（手機 App 版先不放）。網頁版是 shoot.web.ts。 */
export type Shell = { x: number; y: number; size: number; /** 晚幾毫秒。 */ late?: number; hue?: number };
export function shoot(_: readonly Shell[]): void {}
