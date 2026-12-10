import * as Brightness from "expo-brightness";
import { useEffect } from "react";

/**
 * 顯示 QR Code 時螢幕亮度自動調到最亮（杜杜龍 2026-12-10，全站所有 QR Code）：
 * App（iOS／Android）用 expo-brightness 把「這個 App 的畫面亮度」調到最大，QR Code 收起來就還原。
 * 同時有好幾個 QR Code 時用計數，最後一個收起才還原。網頁版見 qr-bright.web.ts。
 */
let count = 0;
let saved: number | null = null;

export function useQrBright(): void {
  useEffect(() => {
    count++;
    if (count === 1) {
      void Brightness.getBrightnessAsync()
        .then((b) => {
          saved = b;
          return Brightness.setBrightnessAsync(1);
        })
        .catch(() => undefined);
    }
    return () => {
      count--;
      if (count === 0) {
        const back = saved;
        saved = null;
        // 還原成原本的亮度；拿不到原本的值就交回系統自動亮度。
        void (back == null ? Brightness.restoreSystemBrightnessAsync?.() : Brightness.setBrightnessAsync(back))?.catch(() => undefined);
      }
    };
  }, []);
}
