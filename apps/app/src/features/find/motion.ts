/** 找課頁的動作（手機 App 版：先不放，直接換）。網頁版是 motion.web.ts。 */
import type { HostInstance } from "react-native";

export type Spots = ReadonlyMap<string, { x: number; y: number; w: number }>;
type Box = HostInstance | null;
/** 每一區的圖示現在在哪裡（dataSet.fly 標的那幾個）。 */
export const spotsIn = (_box: Box): Spots => new Map();
/** 圖示從剛剛的位置飛到新的位置。 */
export const flyFrom = (_box: Box, _from: Spots): void => undefined;
/** 從左邊或右邊滑進來。 */
export const slideIn = (_el: Box, _by: 1 | -1): void => undefined;
/** 卡片翻過去、翻回來；done＝翻完了。 */
export const turnAway = (_el: Box, done: () => void): void => done();
export const turnBack = (_el: Box): void => undefined;
export const flipIn = (_el: Box): void => undefined;
export const flipOut = (_el: Box, done: () => void): void => done();
/** 禮物盒的蓋子：一直抖、飛走。 */
export const shakeLid = (_el: Box): void => undefined;
export const popLid = (_el: Box): void => undefined;
/** 手指左右拖：內容跟著走，放開換下一區。 */
export const dragSide = (_el: Box, _o: { on: (by: 1 | -1) => void; still: boolean }): (() => void) => () => undefined;
/** 手指（或滑鼠）放開。 */
export const onRelease = (_do: () => void): (() => void) => () => undefined;
