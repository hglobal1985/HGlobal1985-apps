/** 搖手機（手機 App 版先沒有，用按的）。網頁版是 motion.web.ts。 */
import type { CanShake, Listen } from "./motion-types.ts";

export const canShake = (): CanShake => "none";
export const readyShake = (_: (can: CanShake) => void): (() => void) => () => undefined;
export const wakeShake = (): void => undefined;
export const listenShake = (_: Listen): (() => void) => () => undefined;
export const buzz = (_: number | number[]): void => undefined;
