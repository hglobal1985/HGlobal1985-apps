import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import { resolveUrl } from "@/api/client";

/**
 * 獎章尺寸（杜杜龍 2026-12-09 第三次調整，串接指令 2026-12-09.15）：**讓「獎章本身」一樣寬**——實拍版的獎章是斜放的照片，
 * 外框一樣寬時斜得多的鑽石看起來比較窄，所以改用中央量好的真實寬度（沿著斜邊量，plate）縮放：獎章本身顯示成這套樣式的
 * display 寬（以基準寬 48 換算；實拍版 34、平面版 34、2016 版 58，杜杜龍 2026-12-09 指定，數字照讀中央）。全站同一個基準寬 `BADGE_WIDTH`，
 * 首頁、我、認識他、人物清單都一樣，放在寬 `BADGE_COL` 的欄位裡左右上下置中，整排對齊同一條中線。
 * 高度照比例；特別高的（平面版皇冠大使）超過 `BADGE_MAX_H` 時整個等比例縮小。
 * 歷史：2026-11-14 高 92；2026-12-08 人物清單高 70；2026-12-09 先「高度一樣 56」，再「外框寬度一樣 48」，最後改成獎章本身一樣寬。
 */
export const BADGE_WIDTH = 48;
export const BADGE_MAX_H = 80;
/** 獎章欄位寬（三套裡最寬的 2016 版約 58 也放得下；串接指令 2026-12-09.16 起 60，原本 56）。 */
export const BADGE_COL = 60;
/** 舊名稱：抬頭預留的寬度＝獎章欄位寬度。 */
export const BADGE_W = BADGE_COL;

/** 中央給的徽章尺寸：width×height 是整張圖，top／bottom／left／right 是圖案本體的上下左右緣（左右緣 2026-12-09.13 起才有）；plate＝獎章本身沿斜邊的真實寬度、display＝這套樣式要顯示多寬（以 48 換算，2026-12-09.15 起才有）。ref 不再使用。 */
export type BadgeArt = { width: number; height: number; top: number; bottom: number; left?: number; right?: number; plate?: number; display?: number; ref?: number };

/** 外框（w×h＝獎章本體）與整張圖要畫多大、往左上移多少（img），超出外框的透明空白藏起來。 */
export type BadgeBox = { w: number; h: number; img: { w: number; h: number; x: number; y: number } };

/**
 * 徽章的顯示大小（串接指令 2026-12-09.15）：外框＝本體（left～right、top～bottom），縮放比例＝(display × width ÷ 48) ÷ plate（獎章本身一樣寬），高度照比例；width＝基準寬；
 * 超過 maxH 就整個等比例縮小。整張圖照原比例放大、往左上移，四周空白藏在外框外。不拉長、不壓扁、圖檔不裁切。沒給尺寸就用舊的 380×720 直式比例、整張顯示。
 */
export function badgeBox(art: BadgeArt | null | undefined, width = BADGE_WIDTH, maxH = Math.round((BADGE_MAX_H * width) / BADGE_WIDTH)): BadgeBox {
  if (!art || !(art.height > 0) || !(art.width > 0)) {
    const h = Math.min(maxH, Math.round((width * 720) / 380));
    const w = Math.round((h * 380) / 720);
    return { w, h, img: { w, h, x: 0, y: 0 } };
  }
  const okY = art.bottom > art.top && art.top >= 0 && art.bottom <= art.height;
  const t = okY ? art.top : 0;
  const b = okY ? art.bottom : art.height;
  const okX = typeof art.left === "number" && typeof art.right === "number" && art.right > art.left && art.left >= 0 && art.right <= art.width;
  const l = okX ? art.left! : 0;
  const r = okX ? art.right! : art.width;
  // 有真實寬度：獎章本身顯示成 display（照基準寬 width 換算）；沒有（舊資料）就讓外框寬＝width。
  const real = typeof art.plate === "number" && art.plate > 0 && typeof art.display === "number" && art.display > 0;
  let k = real ? (art.display! * width) / BADGE_WIDTH / art.plate! : width / (r - l);
  if ((b - t) * k > maxH) k = maxH / (b - t);
  return { w: Math.max(1, Math.round((r - l) * k)), h: Math.max(1, Math.round((b - t) * k)), img: { w: art.width * k, h: art.height * k, x: -l * k, y: -t * k } };
}

/**
 * 疊在頭像上的小獎章（聊天、留言板）：獎章本身最寬不超過 base（杜杜龍 2026-12-20：選 2016 版時橢圓獎章 display 58，
 * 疊在聊天頭像上太巨大，要和銅章一樣大）。只會縮小超過的，原本不超過的（實拍版、平面版、銅章）大小不變。
 */
export function capOverlayBadgeWidth(width: number, base: number, art: BadgeArt | null | undefined): number {
  if (!art || !(typeof art.display === "number" && art.display > 0 && typeof art.plate === "number" && art.plate > 0)) return width;
  const body = (art.display * width) / BADGE_WIDTH;
  return body > base ? Math.round((base * BADGE_WIDTH) / art.display) : width;
}

/** 閃光球的位置（圖案範圍內的比例 x、y）、大小、出現時間點。多顆錯開，像星星此起彼落地閃。 */
const SPARKS = [
  { x: 0.28, y: 0.12, size: 15, delay: 0, period: 2600 },
  { x: 0.74, y: 0.42, size: 12, delay: 900, period: 3000 },
  { x: 0.36, y: 0.74, size: 14, delay: 1700, period: 2800 },
  { x: 0.8, y: 0.9, size: 10, delay: 2300, period: 3200 },
];

/** 一顆星形閃光球：中心亮點＋十字與斜十字的細光芒＋柔和光暈。 */
function Spark({ cx, cy, size, delay, period, still }: { cx: number; cy: number; size: number; delay: number; period: number; still: boolean }) {
  const k = useRef(new Animated.Value(0)).current; // 0＝看不見，1＝最亮
  useEffect(() => {
    if (still) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(k, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
        Animated.timing(k, { toValue: 0, duration: 420, easing: Easing.in(Easing.quad), useNativeDriver: true }),
        Animated.delay(Math.max(0, period - 680)),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, k, delay, period]);
  const scale = k.interpolate({ inputRange: [0, 1], outputRange: [0.2, 1] });
  const spin = k.interpolate({ inputRange: [0, 1], outputRange: ["-35deg", "0deg"] });
  const arm = { position: "absolute" as const, backgroundColor: "#fffdf0", borderRadius: 2 };
  return (
    <Animated.View
      pointerEvents="none"
      style={{ position: "absolute", left: cx - size / 2, top: cy - size / 2, width: size, height: size, opacity: k, transform: [{ scale }, { rotate: spin }], alignItems: "center", justifyContent: "center" }}
    >
      <View style={[styles.glow, { width: size * 0.9, height: size * 0.9, borderRadius: size }]} />
      <View style={[arm, { width: size, height: 2, top: size / 2 - 1 }]} />
      <View style={[arm, { width: 2, height: size, left: size / 2 - 1 }]} />
      <View style={[arm, { width: size * 0.62, height: 1.5, top: size / 2 - 0.75, left: size * 0.19, transform: [{ rotate: "45deg" }], opacity: 0.8 }]} />
      <View style={[arm, { width: size * 0.62, height: 1.5, top: size / 2 - 0.75, left: size * 0.19, transform: [{ rotate: "-45deg" }], opacity: 0.8 }]} />
      <View style={[styles.core, { width: size * 0.36, height: size * 0.36, borderRadius: size }]} />
    </Animated.View>
  );
}

/**
 * 獎銜徽章圖＋星星般閃爍的閃光球：在徽章圖案上，幾顆小星形光球此起彼落地亮起、旋轉、淡出。
 * 系統開啟「減少動態效果」時只顯示靜態徽章。
 */
export function RankBadge({ url, label, art, layoutHeight = BADGE_WIDTH }: { url: string; label?: string | null; art?: BadgeArt | null; layoutHeight?: number }) {
  const [failed, setFailed] = useState(false);
  const breathe = useRef(new Animated.Value(0)).current;
  const [still, setStill] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setStill(v)).catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);
  // 呼吸：整個徽章（含閃光球）慢慢放大再縮回，只改大小、不變半透明；不影響版面（transform 不佔位）。
  useEffect(() => {
    if (still || failed) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [still, failed, breathe]);
  const scale = breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.1] });
  // 外框就是獎章本體（badgeBox），閃光球用本體的比例位置，一定落在圖案上。
  const box = useMemo(() => badgeBox(art), [art]);
  const { w, h } = box;
  if (failed) return null;
  const K = w / BADGE_WIDTH; // 閃光球的大小以外框寬 48 為基準，隨徽章等比縮放（串接指令 三、13）
  return (
    // 欄位寬度固定、獎章左右上下置中；外框高度＝max(layoutHeight, 獎章高)，不溢出、不被切掉。
    // 外框＝獎章本體（四周透明空白藏起來），垂直置中。
    // 欄位寬度固定 BADGE_COL、獎章左右置中（杜杜龍 2026-12-09：整排對齊同一條中線）；高度至少 layoutHeight，比它高就撐開，不再溢出被切掉。
    <View style={{ width: Math.max(w, BADGE_COL), height: Math.max(layoutHeight, h), overflow: "visible", alignItems: "center", justifyContent: "center" }} accessible accessibilityRole="image" accessibilityLabel={label ? `${label}徽章` : "獎銜徽章"}>
      <Animated.View style={{ width: w, height: h, transform: [{ scale }] }}>
        <BadgeBody url={url} box={box} onError={() => setFailed(true)} style={CONTRAST_FILTER} />
        {!still ? SPARKS.map((s, i) => <Spark key={i} cx={s.x * w} cy={s.y * h} size={s.size * K} delay={s.delay} period={s.period} still={still} />) : null}
      </Animated.View>
    </View>
  );
}

/**
 * 靜態獎章圖（杜杜龍 2026-12-08：課程頁「人物」清單右側的獎章，**不要動畫**——沒有呼吸、沒有閃光球）。
 * 和會員抬頭的 `RankBadge` 同一張中央徽章圖，但**不加陰影、對比或任何特效**（杜杜龍 2026-12-08），原圖照樣顯示；width＝獎章本體的寬度（預設全站統一），放在同寬欄位裡置中，大小照 `badgeBox`。圖讀不到就不顯示。
 */
export function StaticRankBadge({ url, width = BADGE_WIDTH, label, art, maxHeight }: { url: string; /** 基準寬（預設全站統一的 BADGE_WIDTH；欄位寬照 BADGE_COL 的比例）。 */ width?: number; label?: string | null; art?: BadgeArt | null; /** 最高多少（特別高的圖等比例縮小）；不給就照 BADGE_MAX_H 的比例。 */ maxHeight?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label ? `${label}獎章` : "獎銜獎章"} style={{ width: Math.round((width * BADGE_COL) / BADGE_WIDTH), alignItems: "center", justifyContent: "center" }}>
      <BadgeBody url={url} box={badgeBox(art, width, maxHeight)} onError={() => setFailed(true)} />
    </View>
  );
}

/**
 * 獎章圖：外框 w×h＝獎章本體（排版、置中、對齊都用本體的大小），整張圖照原比例畫大、往左上移（圖檔本身不裁切）。
 * **完整顯示、含陰影（杜杜龍 2026-12-09「右邊和下面被裁切，要完整顯示包括陰影」，取代串接指令「超出外框隱藏、藏起陰影」）**：
 * 外框不再 overflow hidden，本體以外的半透明陰影與邊緣照樣畫出來（只是不佔版面）；四周的透明空白本來就看不到。
 * 整塊不接收點擊（pointerEvents none），露在外框外的透明區域不會擋到旁邊的按鈕。web 的對比濾鏡加在外框上。
 */
function BadgeBody({ url, box, onError, style }: { url: string; box: BadgeBox; onError: () => void; style?: object | null }) {
  return (
    <View pointerEvents="none" style={[{ width: box.w, height: box.h, overflow: "visible" }, style]}>
      <Image source={{ uri: resolveUrl(url) }} resizeMode="stretch" onError={onError} style={{ position: "absolute", left: box.img.x, top: box.img.y, width: box.img.w, height: box.img.h }} accessibilityIgnoresInvertColors />
    </View>
  );
}

/**
 * 徽章對比加強（杜杜龍 2026-11-26：Amway 徽章「又灰又小」）：中央的徽章圖本身就是銀灰色（例如鑽石系列），
 * 沒有被我們淡化（程式沒有任何透明度）；所以只在顯示時加一圈細深色描邊陰影＋略提高對比與飽和度，讓淺色圖在白底上也看得出輪廓。
 * 只動顯示效果，不改圖（圖以中央為準）。native 不支援圖片陰影濾鏡，維持原樣。
 */
const CONTRAST_FILTER = Platform.OS === "web" ? ({ filter: "contrast(1.15) saturate(1.2) drop-shadow(0 0 1px rgba(40,30,10,0.7)) drop-shadow(0 2px 3px rgba(40,30,10,0.35))" } as object) : null;

const styles = StyleSheet.create({
  glow: { position: "absolute", backgroundColor: "rgba(255,236,150,0.55)", shadowColor: "#ffd54a", shadowOpacity: 1, shadowRadius: 8, shadowOffset: { width: 0, height: 0 } },
  core: { position: "absolute", backgroundColor: "#ffffff", shadowColor: "#fff3b0", shadowOpacity: 1, shadowRadius: 5, shadowOffset: { width: 0, height: 0 } },
});
