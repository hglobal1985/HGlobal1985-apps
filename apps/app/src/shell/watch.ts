/** 有沒有網路、有沒有新版（手機 App 版）：新版由商店更新；沒有網路時各頁自己會說。 */
import type { PreviewInfo } from "@shared/ops.ts";

export const useOnline = (): boolean => true;
export const useNewVersion = (): boolean => false;
export const updateNow = (): void => undefined;
export const preview = (): PreviewInfo | null => null;
