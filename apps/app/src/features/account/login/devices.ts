/** 登入中的裝置怎麼寫（純計算）。 */
import { PROVIDERS } from "@kit/session/core.ts";
import type { IconName } from "@kit/ui";
import type { Device } from "@shared/id-api.ts";
import { agoText } from "@shared/time.ts";

export const deviceIcon = (d: Pick<Device, "name" | "platform">): IconName =>
  /ipad|平板/i.test(d.name) ? "tablet-portrait-outline" : d.platform === "ios" || d.platform === "android" || /iphone|android|手機/i.test(d.name) ? "phone-portrait-outline" : "desktop-outline";
/** 「寰宇行動大學、寰宇繳作業・用 LINE 登入・3 天前用過」。從舊版接過來、從主畫面圖示帶過來的，當初用哪一種登入已經不知道，就不寫。 */
export const deviceNote = (d: Pick<Device, "apps" | "how" | "lastAt" | "current">, now?: number): string => {
  const how = PROVIDERS.find((p) => p.id === d.how)?.label;
  return [d.apps.map((a) => a.name).join("、"), how ? `用 ${how} 登入` : "", d.current ? "" : `${agoText(d.lastAt, now)}用過`].filter(Boolean).join("・");
};
