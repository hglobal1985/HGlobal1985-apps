/** 手機 App 沒有 Google 的選檔視窗：手機自己的「檔案」裡就看得到雲端硬碟，用「選檔案」就可以。 */
import type { CloudFile, PickerKeys } from "./google-drive-types.ts";

export const canDrive = (): boolean => false;
export const warmDrive = (): Promise<void> => Promise.resolve();
export const pickDrive = (_: PickerKeys): Promise<CloudFile[]> => Promise.resolve([]);
