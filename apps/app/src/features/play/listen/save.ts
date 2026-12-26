/** 把聲音存進手機（手機 App 版還沒有，先不出現那個選項）。說明看 save.web.ts。 */
import type { PlayInfo } from "@shared/watch/course.ts";
import type { Heard } from "@shared/watch/listen.ts";
import { createStore } from "@kit/store";

export const CAN_SAVE = false;
export const saved = createStore<Readonly<Record<string, number>>>({});
export const findSaved = async (): Promise<void> => undefined;
export const saveSound = async (_h: Heard): Promise<void> => undefined;
export const dropSound = async (_ids: readonly string[]): Promise<void> => undefined;
export const keepSpot = (_id: string, _sec: number): void => undefined;
export const savedPlay = async (_id: string): Promise<PlayInfo | null> => null;
