/** 手機 App 版：先不記停留、不自動播放。說明看 seen.web.ts。 */
import type { RefObject } from "react";
import type { HostInstance } from "react-native";
import { createStore } from "@kit/store";

export const live = createStore<string | null>(null);
export function useSeen(_box: RefObject<HostInstance | null>, _id: string, _plays: boolean): void {}
