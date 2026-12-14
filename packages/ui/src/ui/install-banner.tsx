import { usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Image, PanResponder, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { APP_NAME, APP_ORIGIN } from "@/lib/app-assets";
import { useInstallState } from "@/lib/install-app";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText } from "./text";
import { InstallSteps, tryInstall } from "./install-card";

/** 每換一頁，橫幅停留多久後自動收起（毫秒）。 */
const SHOW_MS = 10_000;

/**
 * 上方浮動「安裝」橫幅（杜杜龍 2026-12-15，照 Chrome 安裝網頁 App 的橫幅樣式）：App 圖示＋「安裝 App 名稱」＋網址＋右邊「安裝」。
 * 手機、平板網頁還沒安裝時，**每換一個頁面都會從上方滑下來**，停 10 秒自動收起，換頁再出現，直到安裝為止（安裝後、App 內建瀏覽器、電腦都不顯示）。
 * 也可以手動滑掉（往上、往左或往右滑，杜杜龍 2026-12-15）；滑掉只收起這一頁，換頁照樣再出現。
 * 浮在畫面上、不推擠下面的內容；整條都可以按（同「安裝」）。Android 一鍵跳出系統安裝視窗，iPhone／iPad 顯示「加入主畫面」教學。
 * 只放在根版面一處（apps/mobile/app/_layout.tsx）。
 */
export function InstallBanner() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const { suggest, native } = useInstallState();
  const [show, setShow] = useState(false);
  const [steps, setSteps] = useState(false);
  const y = useRef(new Animated.Value(-220)).current;
  const x = useRef(new Animated.Value(0)).current;
  const nd = Platform.OS !== "web";
  // 手動滑掉：手指移動超過 8 才算滑（輕點仍是「安裝」）；往上滑 40、左右滑 70 以上就收起，不夠就彈回原位。
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderMove: (_e, g) => {
        x.setValue(g.dx);
        y.setValue(Math.min(0, g.dy));
      },
      onPanResponderRelease: (_e, g) => {
        if (g.dy < -40 || Math.abs(g.dx) > 70) {
          if (Math.abs(g.dx) > 70) Animated.timing(x, { toValue: g.dx > 0 ? 600 : -600, duration: 180, useNativeDriver: nd }).start();
          setShow(false);
        } else {
          Animated.spring(x, { toValue: 0, useNativeDriver: nd }).start();
          Animated.spring(y, { toValue: 0, useNativeDriver: nd }).start();
        }
      },
      onPanResponderTerminate: () => {
        Animated.spring(x, { toValue: 0, useNativeDriver: nd }).start();
        Animated.spring(y, { toValue: 0, useNativeDriver: nd }).start();
      },
    }),
  ).current;

  // 換頁＝重新滑下來；10 秒後自動收起。
  useEffect(() => {
    if (!suggest) return;
    x.setValue(0);
    setShow(true);
    const t = setTimeout(() => setShow(false), SHOW_MS);
    return () => clearTimeout(t);
  }, [path, suggest, x]);
  useEffect(() => {
    Animated.timing(y, { toValue: show && suggest ? 0 : -220, duration: 260, useNativeDriver: Platform.OS !== "web" }).start();
  }, [show, suggest, y]);

  if (Platform.OS !== "web" || !suggest) return steps ? <InstallSteps onClose={() => setSteps(false)} /> : null;
  const go = async () => {
    setShow(false);
    if (!(await tryInstall(native))) setSteps(true);
  };
  const host = APP_ORIGIN.replace(/^https?:\/\//, "");
  return (
    <>
      <Animated.View {...pan.panHandlers} pointerEvents={show ? "box-none" : "none"} style={[styles.wrap, Platform.OS === "web" ? ({ touchAction: "none" } as object) : null, { top: insets.top + space.sm, transform: [{ translateX: x }, { translateY: y }] }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`安裝 ${APP_NAME}`}
          onPress={() => void go()}
          style={[styles.card, { backgroundColor: c.accentSoft, borderColor: c.border }]}
        >
          <Image source={{ uri: "/icon-192.png" }} style={styles.icon} accessibilityIgnoresInvertColors />
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText style={[styles.title, { color: c.text }]} numberOfLines={2}>
              {`安裝 ${APP_NAME}`}
            </AppText>
            <AppText style={[styles.host, { color: c.accentText }]} numberOfLines={1}>
              {host}
            </AppText>
          </View>
          <View style={styles.btn}>
            <AppText style={[styles.btnText, { color: c.accentText }]}>安裝</AppText>
          </View>
        </Pressable>
      </Animated.View>
      {steps ? <InstallSteps onClose={() => setSteps(false)} /> : null}
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space.md, right: space.md, zIndex: 3000, alignItems: "center" },
  card: {
    width: "100%",
    maxWidth: 560,
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.sm,
    borderRadius: radius.lg + 4,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  icon: { width: 52, height: 52, borderRadius: 13 },
  title: { fontSize: 19, fontWeight: "700", lineHeight: 25 },
  host: { fontSize: 14, marginTop: 2 },
  btn: { minHeight: minTouch, minWidth: minTouch + 16, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm },
  btnText: { fontSize: 18, fontWeight: "800" },
});
