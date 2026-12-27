/** 找課這一區現在叫什麼（後台「找課的標題列」改得到）：左邊的選單、那一區的整頁、搜尋結果寫的都是同一個名稱。 */
import { useFront } from "@kit/session";
import { HEAD_LABEL, type HeadKey } from "@shared/gate.ts";

export const useHeadName = (key: HeadKey): string => useFront("heads")?.list.find((x) => x.key === key)?.title ?? HEAD_LABEL[key];
