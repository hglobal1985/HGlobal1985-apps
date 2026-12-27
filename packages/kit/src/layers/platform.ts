/** 返回鍵怎麼接進來（手機 App 版：安卓返回鍵；iPhone 左滑由換頁程式處理）。網頁版是 platform.web.ts。 */
import { router } from "expo-router";
import { BackHandler } from "react-native";
import { LayerStack } from "./stack.ts";

export const layers = new LayerStack();
/** 前面還有沒有我們自己的頁面可以退。手機 App 由換頁程式判斷，這裡不知道。 */
export const canStepBack = (): boolean | null => null;
export const stepBack = (): void => undefined;
export const openWhole = (_href: string): void => undefined;
export const cameByGesture = (): boolean => false;

/** 疊在分頁上面的頁全部收掉，再做 then（backed＝真的有收）。 */
export function toBase(then: (backed: boolean) => void): void {
  const up = router.canDismiss();
  if (up) router.dismissAll();
  then(up);
}

let on = false;
/** 開機時呼叫一次。 */
export function installBack(_isBase?: (path: string) => boolean): void {
  if (on) return;
  on = true;
  BackHandler.addEventListener("hardwareBackPress", () => {
    const top = layers.top();
    if (!top) return false;
    top.close();
    return true;
  });
}
/** 填到一半時關掉分頁、重新整理的提醒：只有網頁需要。 */
export const warnUnload = (_on: boolean): void => undefined;
export const holdPage = (_on: boolean): void => undefined;
export const pageHeld = (): boolean => false;
