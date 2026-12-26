/** 定時關閉：過幾分鐘、或這一筆播完就停。不用計時器：關著螢幕時手機會讓計時器變慢，所以由播放器邊播邊看時間。 */
import { createStore } from "@kit/store";

/** 幾點停（毫秒）；"end"＝這一筆播完；null＝沒有設。 */
export const sleep = createStore<number | "end" | null>(null);
/** 時間到了沒。 */
export const isLate = (now = Date.now()): boolean => {
  const at = sleep.get();
  return typeof at === "number" && now >= at;
};
