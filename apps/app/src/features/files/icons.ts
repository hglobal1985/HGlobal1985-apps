/** 每一種檔案的圖示和顏色：正本在 @shared/file-icon.ts（伺服器先畫的課程頁也用它）。 */
import { fileIcon as iconOf } from "@shared/file-icon.ts";
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";

export const fileIcon = (type: string): [IconName, Tint] => [...iconOf(type)];
