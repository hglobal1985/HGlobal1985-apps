/** 每個房間的圖示和顏色（樣品定稿）。 */
import type { Tint } from "@kit/theme";
import type { IconName } from "@kit/ui";
import type { Room } from "@shared/pages/index.ts";

export const ROOM_LOOK: Record<Room, { icon: IconName; on: IconName; tint: Tint }> = {
  today: { icon: "ph-sun-horizon", on: "ph-sun-horizon-fill", tint: "orange" },
  content: { icon: "ph-stack", on: "ph-stack-fill", tint: "green" },
  people: { icon: "ph-users-three", on: "ph-users-three-fill", tint: "blue" },
  places: { icon: "ph-buildings", on: "ph-buildings-fill", tint: "red" },
  talk: { icon: "ph-megaphone-simple", on: "ph-megaphone-simple-fill", tint: "orange" },
  look: { icon: "ph-palette", on: "ph-palette-fill", tint: "purple" },
  data: { icon: "ph-chart-line-up", on: "ph-chart-line-up-fill", tint: "teal" },
  system: { icon: "ph-gear-six", on: "ph-gear-six-fill", tint: "gray" },
};
