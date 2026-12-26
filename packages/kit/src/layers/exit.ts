/** 停在最後一頁又按返回：先說「再按一次就離開」（手機 App 版；網頁版是 exit.web.ts）。 */
import { router } from "expo-router";
import { BackHandler } from "react-native";

let on = false;
let at = 0;
export function watchExit(say: () => void): void {
  if (on) return;
  on = true;
  // 先登記的後收到：面板、換頁都沒有要處理，才輪到這裡。
  BackHandler.addEventListener("hardwareBackPress", () => {
    if (router.canGoBack() || Date.now() - at < 2500) return false;
    at = Date.now();
    say();
    return true;
  });
}
