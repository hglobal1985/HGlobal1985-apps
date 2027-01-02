/**
 * 「安裝」橫幅：手機、平板還沒安裝時，每換一頁滑出來 10 秒，自己收起，也可以用手撥掉（杜杜龍 2026-12-15）；
 * 位置在主選單上方，從下面滑上來，才不會蓋住頁面標題和搜尋框（杜杜龍 2027-01-02）。整條都可以按。裝好了、iPhone 使用者說裝過了、從主畫面打開的、在 LINE 那些 App 裡面打開的、電腦，都不會出現。
 * 疊在彈窗下面（不蓋住彈窗的按鈕）；聊天室裡面不出現（不蓋住打字框）。
 * 只由 shell/always.tsx 載入（第一個畫面好了才下載，不跟短影音搶）。
 */
import { usePathname } from "expo-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, View } from "react-native";
import { useDeviceInsets, useFloor, useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { AppMark, flashText, Overlay, Press, Text } from "@kit/ui";
import { SITE_NAME } from "@shared/tab-title.ts";
import { useHomePass } from "./pass";
import { install, useCanInstall } from "./state";

const Steps = lazy(() => import("./steps.tsx"));
const HOLD = 10_000;
const AWAY = 320;

export default function InstallPart() {
  useHomePass();
  const can = useCanInstall();
  const path = usePathname();
  const [teach, setTeach] = useState(false);
  // 正在填第一次的資料、正拿通行證給人掃、在聊天室裡打字：不可以蓋住畫面
  const busy = /^\/me\/(join|pass)(\/|$)/.test(path) || /^\/chat\/./.test(path);
  // 換短影音不算換頁；第一次打開先讓他看幾秒影片
  const place = /^\/reel(\/|$)/.test(path) ? "/" : path;
  return (
    <>
      {can && !teach && !busy ? <Banner key={place} wait={place === "/" ? 6000 : 700} onTeach={() => setTeach(true)} /> : null}
      {teach ? (
        <Suspense fallback={null}>
          <Steps onClose={() => setTeach(false)} />
        </Suspense>
      ) : null}
    </>
  );
}

function Banner({ wait, onTeach }: { wait: number; onTeach: () => void }) {
  const { c, sp, sz } = useTheme();
  const { bottom } = useDeviceInsets();
  const floor = useFloor();
  const [on, setOn] = useState(false);
  const x = useRef(new Animated.Value(0)).current;
  const y = useRef(new Animated.Value(AWAY)).current;
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leave = useMemo(() => () => Animated.timing(y, { toValue: AWAY, duration: 240, useNativeDriver: true }).start(() => setOn(false)), [y]);
  useEffect(() => {
    timer.current = setTimeout(() => {
      setOn(true);
      Animated.timing(y, { toValue: 0, duration: 260, useNativeDriver: true }).start();
      timer.current = setTimeout(leave, HOLD);
    }, wait);
    return () => clearTimeout(timer.current);
  }, [wait, y, leave]);
  // 往下 40、往左右 70 以上就收起，不夠就彈回來；輕輕點還是「安裝」
  const drag = useMemo(() => {
    const back = () => {
      Animated.spring(x, { toValue: 0, useNativeDriver: true }).start();
      Animated.spring(y, { toValue: 0, useNativeDriver: true }).start();
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
      onPanResponderMove: (_, g) => {
        x.setValue(g.dx);
        y.setValue(Math.max(0, g.dy));
      },
      onPanResponderTerminate: back,
      onPanResponderRelease: (_, g) => {
        if (Math.abs(g.dx) <= 70 && g.dy <= 40) return back();
        clearTimeout(timer.current);
        if (Math.abs(g.dx) > 70) Animated.timing(x, { toValue: Math.sign(g.dx) * 700, duration: 200, useNativeDriver: true }).start(() => setOn(false));
        else leave();
      },
    });
  }, [x, y, leave]);
  if (!on) return null;
  const go = async () => {
    clearTimeout(timer.current);
    leave();
    if (await pressInstall()) onTeach();
  };
  return (
    <Overlay level="nav" through>
      <View style={{ flex: 1, justifyContent: "flex-end", paddingBottom: (floor || bottom) + 10, paddingHorizontal: 12, alignItems: "center" }}>
        <Animated.View {...drag.panHandlers} style={[{ pointerEvents: "auto", width: "100%", maxWidth: 560, transform: [{ translateX: x }, { translateY: y }] }, { touchAction: "none" } as object]}>
          <Press onPress={() => void go()} label={`安裝 ${SITE_NAME}`} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), padding: sp(12), borderRadius: 20, borderWidth: 1, borderColor: c.border, backgroundColor: c.accentSoft, boxShadow: shadow.float }}>
            <AppMark size={52} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="headline" lines={2}>{`安裝 ${SITE_NAME}`}</Text>
              <Text variant="caption" tone="accent" lines={2}>
                放在主畫面，像 App 一樣打開
              </Text>
            </View>
            <View style={{ minHeight: sz(44), paddingHorizontal: sp(16), borderRadius: 14, justifyContent: "center", backgroundColor: c.accent }}>
              <Text bold tone="onAccent">
                安裝
              </Text>
            </View>
          </Press>
        </Animated.View>
      </View>
    </Overlay>
  );
}

/** 按了「安裝」。回 true＝這台要照圖自己按，把教學打開。 */
export async function pressInstall(): Promise<boolean> {
  const r = await install();
  if (r === "done") flashText("裝好了，回主畫面就看得到");
  return r === "teach";
}
