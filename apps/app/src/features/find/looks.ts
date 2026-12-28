/** 找課每一區的圖示、顏色（首頁的捷徑、找課頁共用）。順序看 HEADS，換順序要一起看顏色：上下相鄰的顏色要差很多（tests/find-menu.test.ts）。 */
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";

export const HEAD_LOOK: Record<HeadKey, { icon: IconName; tint: Tint }> = {
  courses: { icon: "ph-graduation-cap-fill", tint: "ruby" },
  centers: { icon: "ph-buildings-fill", tint: "leaf" },
  people: { icon: "ph-star-fill", tint: "sea" },
  files: { icon: "ph-file-arrow-down-fill", tint: "lagoon" },
  cloud: { icon: "ph-chat-circle-dots-fill", tint: "flame" },
  amway: { icon: "ph-megaphone-fill", tint: "fuchsia" },
  brands: { icon: "ph-storefront-fill", tint: "iris" },
  recipes: { icon: "ph-cooking-pot-fill", tint: "honey" },
  albums: { icon: "ph-images-fill", tint: "sky" },
};
/** 這一版認得的分區：網址上亂寫的、手機裡存的舊資料（已經拿掉的那幾區）都不算。 */
export const headOf = (v: string | undefined): HeadKey | undefined => (v && Object.hasOwn(HEAD_LOOK, v) ? (v as HeadKey) : undefined);
