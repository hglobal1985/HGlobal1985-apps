/** 長按選單的一格。「截圖」每一間聊天室都有，寫法只有這一份（杜杜龍 2026-12-29）。 */
import { Platform } from "react-native";
import type { IconName } from "@kit/ui";

export type MenuPick = { key: string; label: string; icon: IconName; /** 不能用的原因。 */ why?: string; act: () => void };
export const shotPick = (act: () => void): MenuPick => ({ key: "shot", label: "截圖", icon: "hg-shot", why: Platform.OS === "web" ? undefined : "手機 App 版還不能截圖，請用網頁版", act });
