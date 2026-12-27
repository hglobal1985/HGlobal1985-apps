/** 有沒有網路、有沒有新版（手機 App 版）：新版由商店更新；連不上時只看資料那一層說的。 */
import { showingOld } from "@kit/data";
import type { Boot } from "@shared/boot.ts";
import type { PreviewInfo } from "@shared/ops.ts";

export const useOffline = (): boolean => showingOld.use();
export const useNewVersion = (): boolean => false;
export const renewBy = (_href: string, _look?: boolean): boolean => false;
export const updateNow = (): void => undefined;
export const preview = (): PreviewInfo | null => null;
export const fresh = (): Boot["fresh"] => undefined;
