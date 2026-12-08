import { useEffect, useRef, useState, type ElementRef, type RefObject } from "react";
import { AccessibilityInfo, Animated, AppState, Image, Platform, StyleSheet, View } from "react-native";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";

/** 手機有開「減少動態效果」：不輪播，固定顯示一張。 */
function useReduceMotion(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((v) => alive && setOn(!!v)).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", (v) => setOn(!!v));
    return () => {
      alive = false;
      sub?.remove?.();
    };
  }, []);
  return on;
}

/** App 在前景（切到背景、分頁被蓋住就暫停）。 */
function useAppActive(): boolean {
  const [on, setOn] = useState(AppState.currentState !== "background" && AppState.currentState !== "inactive");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setOn(s === "active"));
    return () => sub.remove();
  }, []);
  return on;
}

/** 這個元件目前在畫面上看得到嗎（網頁；滑出畫面就停）。App 版清單本來就一頁 20 位，一律當作看得到。 */
function useOnScreen(ref: RefObject<ElementRef<typeof View> | null>): boolean {
  const [on, setOn] = useState(Platform.OS !== "web" || typeof IntersectionObserver === "undefined");
  useEffect(() => {
    if (Platform.OS !== "web" || typeof IntersectionObserver === "undefined") return;
    const el = ref.current as unknown as Element | null;
    if (!el) return;
    const io = new IntersectionObserver((es) => setOn(!!es[es.length - 1]?.isIntersecting), { rootMargin: "80px" });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return on;
}

const FADE_MS = 250;

/**
 * 會自動輪播的圓形人物照（杜杜龍 2026-12-08）：一位分享者有多張人物封面照時，每張停留「最短～最長」之間的隨機秒數再換下一張（「APP 數值設定 › 人物封面照」，預設隨機 1.5～3 秒；最長 0＝不輪播）。
 * 省流量與省電的規則（不可拿掉）：①只輪播畫面上看得到的，滑出畫面、App 切到背景就停；②下一張先下載好才換（淡入），下載失敗就跳過；
 * ③每個頭像每次停留的秒數各自隨機，不會整頁同一瞬間一起閃；④手機開「減少動態效果」就不輪播。
 * uris＝已經處理好的完整網址（第一張＝一開始顯示的那張）；只有一張時就是一張普通的圖。
 */
export function RotatingPhoto({ uris, size, label }: { uris: string[]; size: number; label: string }) {
  const { c } = useTheme();
  const app = useUiConfig().config.app;
  const max = app.personPhotoMaxSec ?? 3;
  const min = Math.min(max, app.personPhotoMinSec ?? 1.5);
  const box = useRef<ElementRef<typeof View>>(null);
  const reduce = useReduceMotion();
  const active = useAppActive();
  const seen = useOnScreen(box);
  const list = uris.join("\n");
  const run = uris.length > 1 && max > 0 && !reduce && active && seen;
  // 兩層圖輪流在上面：新的一張在上層淡入，舊的留在下層，換圖時不會閃一下底色。
  const [layers, setLayers] = useState<[string, string | null]>([uris[0]!, null]);
  const [top, setTop] = useState<0 | 1>(0);
  const fade = useRef([new Animated.Value(1), new Animated.Value(0)]).current;
  const at = useRef({ idx: 0, top: 0 as 0 | 1, list });
  if (at.current.list !== list) {
    // 換了一批照片（清單重新洗牌、換人）：從頭開始。
    at.current = { idx: 0, top: 0, list };
    fade[0]!.setValue(1);
    fade[1]!.setValue(0);
    setLayers([uris[0]!, null]);
    setTop(0);
  }
  useEffect(() => {
    if (!run) return;
    let dead = false;
    let timer: ReturnType<typeof setTimeout>;
    // 每張停留的時間：最短～最長之間隨機（每個頭像、每一次都各自抽），整頁的頭像不會同一瞬間一起換。
    const wait = () => Math.max(300, (min + Math.random() * (max - min)) * 1000);
    const step = () => {
      const next = (at.current.idx + 1) % uris.length;
      const uri = uris[next]!;
      Image.prefetch(uri)
        .then((ok) => ok !== false, () => false)
        .then((ok) => {
          if (dead) return;
          at.current.idx = next;
          if (ok) {
            const up = (1 - at.current.top) as 0 | 1;
            at.current.top = up;
            fade[up]!.setValue(0);
            setLayers((l) => (up === 0 ? [uri, l[1]] : [l[0], uri]));
            setTop(up);
            Animated.timing(fade[up]!, { toValue: 1, duration: FADE_MS, useNativeDriver: Platform.OS !== "web" }).start();
          }
          timer = setTimeout(step, wait());
        });
    };
    timer = setTimeout(step, wait());
    return () => {
      dead = true;
      clearTimeout(timer);
    };
  }, [run, min, max, list]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View ref={box} accessibilityRole="image" accessibilityLabel={label} style={{ width: size, height: size, borderRadius: size / 2, overflow: "hidden", backgroundColor: c.accentSoft }}>
      <Animated.Image source={{ uri: layers[0] }} resizeMode="cover" style={[styles.fill, { opacity: fade[0], zIndex: top === 0 ? 2 : 1 }]} />
      {layers[1] ? <Animated.Image source={{ uri: layers[1] }} resizeMode="cover" style={[styles.fill, { opacity: fade[1], zIndex: top === 1 ? 2 : 1 }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { position: "absolute", left: 0, top: 0, width: "100%", height: "100%" },
});
