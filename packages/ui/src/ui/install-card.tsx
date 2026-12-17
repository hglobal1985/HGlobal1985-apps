import { useFocusEffect } from "expo-router";
import { useBorderW } from "@/lib/elder-mode";
import { useCallback, useEffect, useRef, useState } from "react";
import Svg, { Circle, Rect } from "react-native-svg";
import { Animated, Easing, Platform, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { InstallIllustration, type InstallIllKind } from "./install-illustrations";
import { APP_NAME } from "@/lib/app-assets";
import { deviceNoun, installNative, isIos, isIpad, likelyInstalledAndroid, markIosInstallDone, useInstallState } from "@/lib/install-app";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText } from "./text";
import { Icon } from "./icon";
import { Button } from "./button";
import { BottomSheet } from "./bottom-sheet";
import { flashText } from "@/ui/flash-notice";

/** 與 App 內建瀏覽器警示條同一組紅色（in-app-banner.tsx）。 */
const RED = "#B3261E";
/**
 * 「加入主畫面」邀請卡（杜杜龍 2026-11-18，全站唯一來源）：只在手機與平板網頁（含 iPad）、還沒安裝時顯示。
                   * 好處：手機推播的來源會顯示「App」、開啟更快。Android 一鍵安裝；iPhone、iPad 顯示「分享 → 加入主畫面」教學。
 * dismissible＝可按 ✕ 先關掉這一次（首頁用）；通知設定頁不可關。
 */
export function InstallCard({ dismissible = false }: { dismissible?: boolean }) {
  const { c } = useTheme();
  const bw = useBorderW(2);
  const { suggest, native } = useInstallState();
  const [hidden, setHidden] = useState(false);
  const [steps, setSteps] = useState(false);
  // ✕ 只是這一次先關掉：重新進入首頁（回到畫面、重新開啟網站）會再出現，直到安裝為止（杜杜龍 2026-11-18）。
  useFocusEffect(
    useCallback(() => {
      setHidden(false);
    }, []),
  );
  if (!suggest || hidden) return null;
  const go = async () => {
    // 先試一鍵安裝（Android 會等安裝許可最多 3 秒）；真的不行（iPhone、或使用者剛取消）才顯示手動教學。
    if (!(await tryInstall(native))) setSteps(true);
  };
  const dismiss = () => setHidden(true);
  return (
    <>
      <View style={[styles.card, { backgroundColor: c.dangerSoft, borderColor: RED, borderWidth: bw }]}>
        <PhoneAppIcon size={34} color={RED} />
        {/* 一行文字，空間不夠時自動換行（杜杜龍 2026-11-18） */}
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText style={styles.title}>安裝至{deviceNoun()}主畫面變成app</AppText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="安裝" onPress={go} style={styles.btn}>
          <AppText style={{ color: "#fff", fontWeight: "800", fontSize: 17 }}>安裝</AppText>
        </Pressable>
        {dismissible ? (
          <Pressable accessibilityRole="button" accessibilityLabel="先關閉這一次" onPress={dismiss} hitSlop={8} style={styles.x}>
            <Icon name="close" size={30} color={RED} />
          </Pressable>
        ) : null}
      </View>
      {steps ? <InstallSteps onClose={() => setSteps(false)} /> : null}
    </>
  );
}

/** 「加入主畫面」手動教學面板（iPhone、iPad、或 Android 等不到一鍵安裝時）：邀請卡與上方安裝橫幅共用（杜杜龍 2026-12-15）。 */
export function InstallSteps({ onClose }: { onClose: () => void }) {
  if (isIos()) return <IosCarousel onClose={onClose} />;
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: space.sm }}>
        <AppText variant="headline">加入主畫面</AppText>
        {likelyInstalledAndroid() ? (
          <AppText style={{ fontWeight: "800", color: RED }}>{`這支手機可能已經安裝過了（例如從超派模式裝過）：請直接從手機桌面點「${APP_NAME}」圖示開啟，就是 App 版。若桌面找不到，再照下面步驟安裝。`}</AppText>
        ) : null}
        <AppText>1. 點瀏覽器右上角的「⋮」選單。</AppText>
        <AppText>2. 選「加入主畫面」或「安裝應用程式」。</AppText>
        <AppText>{`3. 按「安裝」或「新增」，主畫面就會出現「${APP_NAME}」圖示。`}</AppText>
        <Button label="我知道了" onPress={onClose} fullWidth />
      </View>
    </BottomSheet>
  );
}

/** 一段說明文字：[一般, 粗體, 一般, 粗體…] 交錯。 */
type Seg = string[];
type Page = { mark: string; text: Seg; ills: InstallIllKind[] };

/**
 * iPhone／iPad 教學（杜杜龍 2026-12-15 選定：版本二「輪播」的形式＋版本三「時間軸」的內容）：
 * 一次一步、左右滑動或按「下一步」；上方 1—2—3—✓ 時間軸顯示走到哪一步（點數字可直接跳）；第 4 頁是「完成！主畫面出現圖示」。
 * 插圖依 iOS 26 Safari 真實畫面（install-illustrations.web.tsx），iPhone 與 iPad 各畫各的。
 */
function IosCarousel({ onClose }: { onClose: () => void }) {
  const { c } = useTheme();
  const ipad = isIpad();
  const pages: Page[] = [
    ipad
      ? { mark: "1", text: ["點網址列右邊的", "分享"], ills: ["ipad-bar"] }
      : { mark: "1", text: ["點右下角", "⋯", "再點", "分享"], ills: ["iphone-bar", "iphone-menu"] },
    { mark: "2", text: ["往下滑，點", "加入主畫面"], ills: ["share"] },
    { mark: "3", text: ["按右上角", "加入"], ills: ["add"] },
    { mark: "✓", text: ["完成！主畫面出現", APP_NAME], ills: ["home"] },
  ];
  const [w, setW] = useState(0);
  const [k, setK] = useState(0);
  const ref = useRef<ScrollViewInstance | null>(null);
  const go = (i: number) => {
    setK(i);
    ref.current?.scrollTo({ x: i * w, animated: true });
  };
  // 字級（杜杜龍 2026-12-16：文字全部置中、超級大；拿掉最下面兩個按鈕）：iPad 等寬畫面再放大一級。
  const big = w >= 600;
  const F = { title: big ? 40 : 28, step: big ? 38 : 27, dot: big ? 52 : 40 };
  return (
    <BottomSheet onClose={onClose}>
      <View style={{ gap: space.sm }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <AppText style={{ fontSize: F.title, lineHeight: F.title * 1.3, fontWeight: "900", textAlign: "center" }}>手動操作教學三步驟</AppText>
        {/* 時間軸：1—2—3—✓，走過的實心深綠、目前這一步放大，點了直接跳到那一步 */}
        <View style={styles.line}>
          {pages.map((p, i) => (
            <View key={p.mark} style={[styles.lineItem, i === pages.length - 1 && { flexGrow: 0, flexShrink: 0, flexBasis: "auto" }]}>
              <Pressable accessibilityRole="button" accessibilityLabel={i === pages.length - 1 ? "完成" : `第 ${i + 1} 步`} onPress={() => go(i)} hitSlop={8}>
                <View style={[styles.dot, { width: F.dot, height: F.dot, borderRadius: F.dot / 2, backgroundColor: i <= k ? (i === pages.length - 1 ? "#ffd54a" : c.accent) : c.border, transform: [{ scale: i === k ? 1.15 : 1 }] }]}>
                  <AppText style={{ color: i <= k ? (i === pages.length - 1 ? "#222" : "#fff") : c.textMuted, fontWeight: "900", fontSize: F.dot * 0.5 }}>{p.mark}</AppText>
                </View>
              </Pressable>
              {i < pages.length - 1 ? <View style={[styles.bar, { backgroundColor: i < k ? c.accent : c.border }]} /> : null}
            </View>
          ))}
        </View>
        {w > 0 ? (
          <ScrollView
            ref={ref}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEventThrottle={32}
            onScroll={(e) => {
              const i = Math.round(e.nativeEvent.contentOffset.x / w);
              if (i !== k && i >= 0 && i < pages.length) setK(i);
            }}
          >
            {pages.map((p) => (
              <View key={p.mark} style={{ width: w, gap: space.sm }}>
                <AppText style={{ fontSize: F.step, fontWeight: "900", lineHeight: F.step * 1.35, textAlign: "center" }}>
                  {p.text.map((t, j) => (j % 2 ? <AppText key={j} style={{ fontSize: F.step, fontWeight: "900", color: c.accent }}>{`「${t}」`}</AppText> : t))}
                </AppText>
                {p.ills.map((kind) => (
                  <InstallIllustration key={kind} kind={kind} name={APP_NAME} />
                ))}
                {p.mark !== "✓" ? <SwipeHint big={big} /> : null}
                {/* 第一個畫面的大按鈕（杜杜龍 2026-12-17）：蘋果裝置的 Safari 沒辦法知道主畫面有沒有裝過，由使用者自己按「我已經安裝」，這個瀏覽器之後就不再跳安裝提醒。 */}
                {p.mark === "1" ? (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="我已經安裝，不要再提醒"
                    onPress={() => {
                      markIosInstallDone();
                      flashText("好的，不會再提醒安裝");
                      onClose();
                    }}
                    style={{ alignSelf: "center", minHeight: big ? 76 : 60, paddingHorizontal: space.lg, borderRadius: 999, backgroundColor: c.accent, alignItems: "center", justifyContent: "center", marginTop: space.sm }}
                  >
                    <AppText style={{ color: "#fff", fontWeight: "900", fontSize: big ? 30 : 22, textAlign: "center" }}>我已經安裝，不要再提醒</AppText>
                  </Pressable>
                ) : null}
              </View>
            ))}
          </ScrollView>
        ) : null}
      </View>
    </BottomSheet>
  );
}

/** 「向左滑看下一步」提示（杜杜龍 2026-12-16：要有明顯的向左滑標示）：淡綠膠囊＋左右來回晃動的箭頭與手指。 */
function SwipeHint({ big }: { big: boolean }) {
  const fs = big ? 32 : 24;
  const { c } = useTheme();
  const x = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(x, { toValue: -14, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(x, { toValue: 0, duration: 600, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [x]);
  return (
    <View style={[styles.swipe, { backgroundColor: c.accentSoft, borderColor: c.accent }]}>
      <Animated.View style={{ flexDirection: "row", alignItems: "center", transform: [{ translateX: x }] }}>
        <AppText style={{ fontSize: fs + 4 }}>👈</AppText>
        <Icon name="chevron-back" size={fs} color={c.accent} />
        <View style={{ marginLeft: -14 }}>
          <Icon name="chevron-back" size={fs} color={c.accent} />
        </View>
      </Animated.View>
      <AppText style={{ color: c.accent, fontWeight: "900", fontSize: fs, lineHeight: fs * 1.3 }}>向左滑，看下一步</AppText>
    </View>
  );
}

/** 按「安裝」：先試一鍵安裝（Android 等最多 3 秒）；不行（iPhone、或剛取消）回 false，呼叫端顯示 InstallSteps。 */
export async function tryInstall(native: boolean): Promise<boolean> {
  if (!native && !isIos()) flashText("準備安裝中…");
  const ok = await installNative();
  if (ok === null) return false;
  if (ok) flashText("已加入主畫面");
  return true;
}

/** 手機輪廓＋桌面上排好的 App 小點點（杜杜龍 2026-11-18）：示意「裝到手機主畫面」。 */
function PhoneAppIcon({ size, color }: { size: number; color: string }) {
  const dots = [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => ({ x: 8.5 + c * 5, y: 8.5 + r * 5.5 })));
  return (
    <Svg width={size * 0.7} height={size} viewBox="0 0 24 34" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Rect x="1.5" y="1.5" width="21" height="31" rx="4.5" fill="none" stroke={color} strokeWidth="2.2" />
      <Rect x="9" y="3.6" width="6" height="1.6" rx="0.8" fill={color} />
      {dots.map((d, i) => (
        <Circle key={i} cx={d.x + 1} cy={d.y + 2} r="1.7" fill={color} />
      ))}
      <Rect x="9.5" y="28.4" width="5" height="1.4" rx="0.7" fill={color} />
    </Svg>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 2, borderRadius: radius.md, paddingVertical: space.sm, paddingHorizontal: space.md, minHeight: minTouch },
  title: { color: RED, fontWeight: "800", fontSize: 15, lineHeight: 22 },
  btn: { minHeight: minTouch, paddingHorizontal: 14, borderRadius: 14, backgroundColor: RED, alignItems: "center", justifyContent: "center" },
  // 與首頁公告跑馬燈的 ✕ 同尺寸、同粗細、同位置（ticker.tsx）。
  swipe: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm, borderWidth: 3, borderRadius: 999, minHeight: minTouch + 8, paddingHorizontal: space.lg, paddingVertical: space.xs, alignSelf: "center", marginTop: space.xs },
  line: { flexDirection: "row", alignItems: "center", paddingVertical: 2 },
  lineItem: { flex: 1, flexDirection: "row", alignItems: "center" },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  bar: { flex: 1, height: 3, marginHorizontal: 4, borderRadius: 2 },
  x: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -space.sm },
});
