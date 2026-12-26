/** 這支手機是哪一種（手機 App 版）。 */
import { Dimensions, PixelRatio, Platform } from "react-native";
import type { DeviceRaw } from "@shared/device.ts";

export async function deviceNow(): Promise<DeviceRaw> {
  const { width: w, height: h } = Dimensions.get("screen");
  const seen = Dimensions.get("window");
  const known = Platform.constants as { Model?: string; Release?: string; systemName?: string; interfaceIdiom?: string };
  const ios = Platform.OS === "ios";
  const osVer = String(ios ? Platform.Version : (known.Release ?? Platform.Version));
  // 寫成和瀏覽器一樣的樣子，伺服器用同一套規則看
  const ua = ios ? `${known.interfaceIdiom === "pad" ? "iPad" : "iPhone"}; CPU iPhone OS ${osVer.replace(/\./g, "_")} like Mac OS X` : `Linux; Android ${osVer}; ${known.Model ?? "K"})`;
  return { ua, w, h, dpr: PixelRatio.get(), viewport: `${Math.round(seen.width)}x${Math.round(seen.height)}`, standalone: true, model: known.Model ?? "", osVer, touch: true, lang: "zh-TW", net: "", memory: 0, app: Platform.OS };
}
/** 手機 App 從連結打開時，網址由換頁程式處理。 */
export const firstUrl = (): string => "";
export const pageTitle = (): string => "";
