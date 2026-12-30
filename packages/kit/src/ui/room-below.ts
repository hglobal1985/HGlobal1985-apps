/** 沒有捲動時，這一塊的最上面到畫面最下面有多高（手機 App 版：還沒做，回 null＝照原本的大小）。網頁版是 room-below.web.ts。 */
import type { RefObject } from "react";
import type { HostInstance } from "react-native";

export const useRoomBelow = (_at: RefObject<HostInstance | null>): number | null => null;
