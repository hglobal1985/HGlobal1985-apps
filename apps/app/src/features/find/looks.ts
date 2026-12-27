/** 找課每一區的圖示、顏色、數字的說法（首頁的捷徑、找課頁共用）。 */
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";

export const HEAD_LOOK: Record<HeadKey, { icon: IconName; tint: Tint; /** 數字後面接什麼。 */ unit: string }> = {
  mine: { icon: "ph-microphone-stage-fill", tint: "green", unit: "個教材" },
  courses: { icon: "ph-graduation-cap-fill", tint: "green", unit: "個教材" },
  centers: { icon: "ph-buildings-fill", tint: "red", unit: "個教材" },
  files: { icon: "ph-file-arrow-down-fill", tint: "orange", unit: "個檔案" },
  cloud: { icon: "ph-cloud-fill", tint: "orange", unit: "" },
  amway: { icon: "ph-megaphone-fill", tint: "purple", unit: "個教材" },
  brands: { icon: "ph-storefront-fill", tint: "blue", unit: "個教材" },
  recipes: { icon: "ph-cooking-pot-fill", tint: "teal", unit: "道" },
  albums: { icon: "ph-images-fill", tint: "orange", unit: "張" },
  homework: { icon: "ph-clipboard-text-fill", tint: "gray", unit: "" },
};
/** 沒有數字的那兩區：左邊寫什麼。 */
export const NO_COUNT: Partial<Record<HeadKey, string>> = { cloud: "最新", homework: "打開" };
/** 首頁的捷徑帶來的 ?head=；亂寫的不理。 */
export const headOf = (v: string | undefined): HeadKey | undefined => (v && Object.hasOwn(HEAD_LOOK, v) ? (v as HeadKey) : undefined);
