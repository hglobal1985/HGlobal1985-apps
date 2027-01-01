/** 扭蛋的音樂和音效（手機 App 版先沒有聲音；網頁版見 sound.web.ts）。 */
import type { GachaSound } from "./sound-types.ts";

const none = (): void => undefined;
export const createSound = (): GachaSound => ({ volume: none, music: none, play: none, hit: none, tap: none, tick: none, stop: none });
