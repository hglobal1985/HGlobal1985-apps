import { useCaptionFont } from "./caption-fonts";
import { CAPTION_FONTS, captionBg, captionPx, captionScale, captionStroke, captionTextShadow, useCaptionStyle, type CaptionStyle } from "./caption-style";

/** 一句 CC 字幕（網頁版）。樣式一律讀「字幕設定」；style＝設定頁預覽用（不讀存檔）。 */
export function CaptionText({ text, adminSize = 2, style, scale = 1, boxWidth = 0 }: { text: string; adminSize?: number; style?: CaptionStyle; /** 預覽圖縮小時用。 */ scale?: number; /** 播放畫面目前的寬度：字幕照它自動縮放（設定的大小以橫式全螢幕為準）。 */ boxWidth?: number }) {
  const saved = useCaptionStyle();
  const st = style ?? saved;
  useCaptionFont(st.font); // 裝置沒有這種字就自動下載（下載好自動換上）
  const px = Math.round(captionPx(st, adminSize) * scale * captionScale(boxWidth));
  const bg = captionBg(st);
  return (
    <span style={{ display: "inline-block", maxWidth: "100%", padding: bg ? `${Math.round(px * 0.17)}px ${Math.round(px * 0.55)}px` : 0, borderRadius: Math.round(px / 3), background: bg, color: st.color, fontFamily: CAPTION_FONTS[st.font].css, fontWeight: st.bold ? 700 : 400, fontSize: px, lineHeight: 1.4, letterSpacing: st.spacing ? "0.08em" : undefined, textShadow: captionTextShadow(st, px), ...captionStroke(st, px), textAlign: "center", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
      {text}
    </span>
  );
}
