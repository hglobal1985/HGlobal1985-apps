/** 發聲和震動（手機 App 版）。網頁版是 engine.web.ts。 */
import * as Haptics from "expo-haptics";
import type { SoundNote } from "../skin/types.ts";
import type { Feel } from "./feel.ts";

/** 照音符發聲：手機 App 版先沒有。 */
export const ring = (_notes: readonly SoundNote[], _k = 1): void => undefined;

export function react(kind: Feel, on: { sound: boolean; buzz: boolean }): void {
  if (!on.buzz) return;
  const go =
    kind === "done"
      ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
      : kind === "error"
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        : Haptics.impactAsync(kind === "like" ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
  void go.catch(() => undefined);
}
