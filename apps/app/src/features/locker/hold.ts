/** 手機 App 版：換一列幾張以後不用另外對位置。說明看 hold.web.ts。 */
import type { RefObject } from "react";
import type { HostInstance } from "react-native";

export type Mark = { id: string; top: number };
export const markIn = (_box: RefObject<HostInstance | null>): Mark | null => null;
export const settle = (_box: RefObject<HostInstance | null>, _mark: Mark | null, _offset: number): void => undefined;
export function useWheelZoom(_box: RefObject<HostInstance | null>, _onStep: (by: 1 | -1) => void): void {}
