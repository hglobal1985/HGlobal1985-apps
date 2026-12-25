/** 找課每一列標題的圖示和顏色（首頁的捷徑、找課頁共用）。 */
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";

export const HEAD_LOOK: Record<HeadKey, { icon: IconName; tint: Tint }> = {
  mine: { icon: "ph-microphone-stage-fill", tint: "green" },
  courses: { icon: "ph-graduation-cap-fill", tint: "green" },
  centers: { icon: "ph-buildings-fill", tint: "red" },
  files: { icon: "ph-file-arrow-down-fill", tint: "orange" },
  cloud: { icon: "ph-cloud-fill", tint: "orange" },
  amway: { icon: "ph-megaphone-fill", tint: "purple" },
  brands: { icon: "ph-storefront-fill", tint: "blue" },
  recipes: { icon: "ph-cooking-pot-fill", tint: "teal" },
  albums: { icon: "ph-images-fill", tint: "orange" },
  homework: { icon: "ph-clipboard-text-fill", tint: "gray" },
};
