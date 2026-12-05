import { createContext, forwardRef, useContext, useState, type ElementRef, type ReactNode } from "react";
import { Image, Platform, StyleSheet, View } from "react-native";
import { useLayout } from "@/theme/layout";

/**
 * 舞台最大寬度：預設＝手機 720、大螢幕用閱讀寬度（theme/layout.ts 的 readMax）；
 * 課程頁大螢幕左右兩欄時，左欄用 StageWidth.Provider value={null} 讓舞台填滿左欄（杜杜龍 2026-11-18）。
 */
export const StageWidth = createContext<number | null | undefined>(undefined);

/** 舞台與播放控制列共用的最大寬度（undefined＝填滿外框）。 */
export function useStageMax(): number | undefined {
  const ctx = useContext(StageWidth);
  const { readMax } = useLayout();
  if (ctx === null) return undefined;
  return ctx ?? readMax;
}

/**
 * 課程頁上方「舞台」：黑底滿版、中間是 16:9（最寬見 useStageMax）。
 * 影片／YouTube 播放區與課程介紹頁的 EDM 區都用它，所以兩頁上方的高度永遠一模一樣，
 * 底下的內容不會因為切換頁面而上下跳動。要改高度或比例，只改這裡。
 */
export const StageFrame = forwardRef<ElementRef<typeof View>, { children?: ReactNode }>(function StageFrame({ children }, ref) {
  const maxWidth = useStageMax();
  const { size } = useLayout();
  const phone = size === "compact" && maxWidth === 720; // 手機（上下排列）固定高度 180（杜杜龍 2026-12-05）；平板、電腦維持 16:9
  return (
    <View style={styles.band}>
      <View ref={ref} style={[styles.inner, phone ? { height: STAGE_PHONE_H } : { aspectRatio: 16 / 9 }, { maxWidth }]}>
        {children}
      </View>
    </View>
  );
});

/** 舞台的外框樣式（手機固定高度、其他 16:9）：舊版播放器等不走 StageFrame 的地方用它，比例只在這個檔案決定（杜杜龍 2026-12-05）。 */
export function useStageBoxStyle(): { width: "100%"; aspectRatio?: number; height?: number } {
  const { size } = useLayout();
  return size === "compact" ? { width: "100%", height: STAGE_PHONE_H } : { width: "100%", aspectRatio: 16 / 9 };
}

/**
 * 「比例不符自動放大填滿」（杜杜龍 2026-12-05 全 App 規則）：外框是什麼比例都不鎖死，內容（影片 iframe 等固定 16:9 的東西）
 * 依外框大小等比放大到剛好蓋滿，多出的部分裁掉（和圖片的 cover 一樣）。內容用 `ratio`（預設 16:9）。
 */
export function FillBox({ children, ratio = 16 / 9 }: { children: ReactNode; ratio?: number }) {
  const [box, setBox] = useState({ w: 0, h: 0 });
  const cw = box.w && box.h ? Math.max(box.w, box.h * ratio) : 0;
  const ch = cw ? cw / ratio : 0;
  return (
    <View style={StyleSheet.absoluteFill} onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      <View style={cw ? { position: "absolute", width: cw, height: ch, left: (box.w - cw) / 2, top: (box.h - ch) / 2 } : StyleSheet.absoluteFill}>{children}</View>
    </View>
  );
}

/**
 * 照片完整顯示（置中、不裁切），多出來的空白用「同一張照片放大並超級模糊」填滿（杜杜龍 2026-12-05：音檔人物照）。
 * 放在 StageFrame（或任何有固定大小的框）裡；網頁用 CSS 模糊，App 用 blurRadius。
 */
export function BlurredContain({ uri, label }: { uri: string; label?: string }) {
  return (
    <>
      <Image
        source={{ uri }}
        blurRadius={40}
        resizeMode="cover"
        style={[StyleSheet.absoluteFill, Platform.OS === "web" ? ({ filter: "blur(28px)", transform: [{ scale: 1.25 }] } as object) : null]}
        accessibilityIgnoresInvertColors
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.15)" }]} />
      <Image source={{ uri }} resizeMode="contain" style={StyleSheet.absoluteFill} accessibilityLabel={label} accessibilityIgnoresInvertColors />
    </>
  );
}

/** 手機版課程頁最上方影片／封面區的高度（px）。 */
export const STAGE_PHONE_H = 180;

const styles = StyleSheet.create({
  band: { backgroundColor: "#000", alignItems: "center" },
  inner: { width: "100%", overflow: "hidden" }, // 比例（平板電腦 16:9）／高度（手機 180）由 StageFrame 依裝置另外給，不放在這裡（避免舊樣式殘留把高度又鎖回 16:9）
});
