import Svg, { Path } from "react-native-svg";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 底部主選單「短影音」分頁圖示（杜杜龍 2026-12-22 從 20 款裡選第 16 款「幼苗＋播放」，App 主題）。
 * 未選取＝線條；選取＝實心（螢幕框塗滿、播放三角形鏤空，兩片葉子也塗滿），和「課程」分頁的做法一樣。
 * 大小由主選單決定（至尊模式自動放大）。
 */
const BOX = "M7 9h10a3 3 0 0 1 3 3v6.5a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z";
const PLAY = "M10.5 12.5v5.5l4.4-2.75z";
/** 選取時鏤空用的三角形：放大一點、而且不描邊（描邊會把洞吃掉，杜杜龍 2026-12-22 回報選取後三角形幾乎看不見）。 */
const PLAY_HOLE = "M9.6 11.6v7.3l5.9-3.65z";
const STEM = "M12 9V6.5";
const LEAVES = "M12 6.5c0-2.2-1.8-3.8-4.2-3.8 0 2.2 1.8 3.8 4.2 3.8zM12 6.5c0-2.2 1.8-3.8 4.2-3.8 0 2.2-1.8 3.8-4.2 3.8z";

export function ReelsIcon({ size = 24, color, active }: { size?: number; color: string; active?: boolean }) {
  const s = { stroke: color, strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  return (
    <Svg width={size * UI_SCALE} height={size * UI_SCALE} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {active ? (
        <>
          <Path d={BOX} fill="none" {...s} />
          <Path d={`${BOX}${PLAY_HOLE}`} fill={color} fillRule="evenodd" />
        </>
      ) : (
        <Path d={BOX} fill="none" {...s} />
      )}
      {active ? null : <Path d={PLAY} fill="none" {...s} />}
      <Path d={STEM} fill="none" {...s} />
      <Path d={LEAVES} fill={active ? color : "none"} {...s} />
    </Svg>
  );
}
