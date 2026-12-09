import { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, Platform, StyleSheet, View } from "react-native";
import { resolveUrl } from "@/api/client";

/**
 * 獎章本體高度：全站唯一一個尺寸＝頭像高度 56（杜杜龍 2026-12-09「三款都太大、沒有置中」：首頁、我、認識他、人物清單一律一樣大）。
 * 歷史：2026-11-14 48→72→108→92；人物清單另用 70。要改大小只改這裡，閃光球大小會跟著縮放。
 */
export const BADGE_SIZE = 56;
/** 舊平面版（380×720）的寬度；中央沒給尺寸時的備援，也是會員抬頭預留的最小寬度。 */
export const BADGE_W = Math.round((BADGE_SIZE * 380) / 720);

/** 中央給的徽章尺寸：width×height 是整張圖，top／bottom／left／right 是圖案本體的上下左右緣（左右緣 2026-12-09.13 起才有）。ref 不再使用。 */
export type BadgeArt = { width: number; height: number; top: number; bottom: number; left?: number; right?: number; ref?: number };

/** 外框（w×h＝獎章本體）與整張圖要畫多大、往左上移多少（img），超出外框的透明空白藏起來。 */
export type BadgeBox = { w: number; h: number; img: { w: number; h: number; x: number; y: number } };

/**
 * 徽章的顯示大小（串接指令 2026-12-09.13，杜杜龍 2026-12-09 選做法 A）：**只顯示獎章本體、每個一樣大**。
 * 各張圖四周的透明空白不一樣多（實拍版 18% 銅章 685×685 裡本體只佔中間），所以外框＝本體（left～right、top～bottom），
 * 本體高度一律是 base，寬度照本體比例；整張圖照原比例放大、往左上移，四周空白藏在外框外。不拉長、不壓扁、圖檔不裁切。
 * 本體太寬（2016 版的橫式橢圓）超過 maxW 時整個等比例縮小，以免擠掉旁邊的姓名。沒給尺寸就用舊的 380×720 直式比例、整張顯示。
 */
export const BADGE_MAX_W = 84; // 2016 版橫式橢圓最寬 84（約 84×54），和直式的高度差不多，看起來一樣大
export function badgeBox(art: BadgeArt | null | undefined, base = BADGE_SIZE, maxW = Math.round((BADGE_MAX_W * base) / BADGE_SIZE)): BadgeBox {
  if (!art || !(art.height > 0) || !(art.width > 0)) {
    const w = Math.round((base * 380) / 720);
    return { w, h: base, img: { w, h: base, x: 0, y: 0 } };
  }
  const okY = art.bottom > art.top && art.top >= 0 && art.bottom <= art.height;
  const t = okY ? art.top : 0;
  const b = okY ? art.bottom : art.height;
  const okX = typeof art.left === "number" && typeof art.right === "number" && art.right > art.left && art.left >= 0 && art.right <= art.width;
  const l = okX ? art.left! : 0;
  const r = okX ? art.right! : art.width;
  let k = base / (b - t);
  if ((r - l) * k > maxW) k = maxW / (r - l);
  return { w: Math.max(1, Math.round((r - l) * k)), h: Math.max(1, Math.round((b - t) * k)), img: { w: art.width * k, h: art.height * k, x: -l * k, y: -t * k } };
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
export function RankBadge({ url, label, art, layoutHeight = BADGE_SIZE }: { url: string; label?: string | null; art?: BadgeArt | null; layoutHeight?: number }) {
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
  const K = h / 72; // 閃光球的大小以 72 高為基準，隨徽章等比縮放
  return (
    // 外層只佔 layoutHeight 的高度（會員抬頭傳 48＝頭像高度，所以徽章放大後上下間距不變）；徽章本體（BADGE_SIZE 高）置中，上下溢出到外面。
    // 外框＝獎章本體（四周透明空白藏起來），垂直置中。
    <View style={{ width: w, height: layoutHeight, overflow: "visible", alignItems: "center", justifyContent: "center" }} accessible accessibilityRole="image" accessibilityLabel={label ? `${label}徽章` : "獎銜徽章"}>
      <Animated.View style={{ width: w, height: h, position: "absolute", top: (layoutHeight - h) / 2, transform: [{ scale }] }}>
        <BadgeBody url={url} box={box} onError={() => setFailed(true)} style={CONTRAST_FILTER} />
        {!still ? SPARKS.map((s, i) => <Spark key={i} cx={s.x * w} cy={s.y * h} size={s.size * K} delay={s.delay} period={s.period} still={still} />) : null}
      </Animated.View>
    </View>
  );
}

/**
 * 靜態獎章圖（杜杜龍 2026-12-08：課程頁「人物」清單右側的獎章，**不要動畫**——沒有呼吸、沒有閃光球）。
 * 和會員抬頭的 `RankBadge` 同一張中央徽章圖，但**不加陰影、對比或任何特效**（杜杜龍 2026-12-08），原圖照樣顯示；height＝獎章本體的高度，大小照 `badgeBox`（只顯示本體、寬度照本體比例）。圖讀不到就不顯示。
 */
export function StaticRankBadge({ url, height, label, art, maxWidth }: { url: string; height: number; label?: string | null; art?: BadgeArt | null; /** 最寬多少（橫式的圖等比例縮小）；不給就照 BADGE_MAX_W 的比例。 */ maxWidth?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label ? `${label}獎章` : "獎銜獎章"}>
      <BadgeBody url={url} box={badgeBox(art, height, maxWidth)} onError={() => setFailed(true)} />
    </View>
  );
}

/** 只露出獎章本體：外框 w×h、超出隱藏，整張圖照原比例畫大、往左上移（圖檔本身不裁切）。web 的對比濾鏡加在外框上，描邊陰影才不會被切掉。 */
function BadgeBody({ url, box, onError, style }: { url: string; box: BadgeBox; onError: () => void; style?: object | null }) {
  return (
    <View style={[{ width: box.w, height: box.h, overflow: "hidden" }, style]}>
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
