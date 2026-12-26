/** 佈景的整頁裝飾（耶誕的下雪、飛過去的雪橇）：第一個畫面好了才下載、才出現，不拖慢打開的速度。平常的佈景沒有。 */
import { usePathname } from "expo-router";
import { useSkin } from "@kit/skin";

export default function AirPart() {
  const { layer: Layer } = useSkin();
  const path = usePathname();
  return Layer ? <Layer path={path} /> : null;
}
