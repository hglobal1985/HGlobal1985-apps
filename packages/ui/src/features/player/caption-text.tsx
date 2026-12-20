import { Text } from "react-native";
import { captionBg, captionDark, CAPTION_LINE_HEIGHT, captionPx, captionScale, useCaptionStyle, type CaptionStyle } from "./caption-style";

/** 一句 CC 字幕（手機 App 版：字體用系統字，框線以陰影代替）。網頁版在 caption-text.web.tsx。 */
export function CaptionText({ text, adminSize = 2, style, scale = 1, boxWidth = 0, boxHeight = 0 }: { text: string; adminSize?: number; style?: CaptionStyle; /** 預覽圖縮小時用。 */ scale?: number; /** 播放畫面目前的寬度：字幕照它自動縮放（設定的大小以橫式全螢幕為準）。 */ boxWidth?: number; /** 播放畫面目前的高度（判斷是不是縮到最矮的小視窗）。 */ boxHeight?: number }) {
  const saved = useCaptionStyle();
  const st = style ?? saved;
  const base = captionPx(st, adminSize);
  const px = Math.round(base * scale * captionScale(boxWidth, boxHeight, base));
  const edge = st.outline || st.shadow;
  return (
    <Text style={{ maxWidth: "100%", paddingVertical: Math.round(px * 0.17), paddingHorizontal: Math.round(px * 0.55), borderRadius: Math.round(px / 3), overflow: "hidden", backgroundColor: captionBg(st), color: st.color, fontWeight: st.bold ? "700" : "400", fontSize: px, lineHeight: Math.round(px * CAPTION_LINE_HEIGHT), letterSpacing: st.spacing ? px * 0.08 : 0, textAlign: "center", ...(edge ? { textShadowColor: captionDark(st) ? "#fff" : "#000", textShadowRadius: st.outline === 2 ? 4 : 2, textShadowOffset: { width: 0, height: st.shadow ? 2 : 0 } } : null) }}>
      {text}
    </Text>
  );
}
