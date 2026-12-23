import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useLayoutEffect, useRef, useState, type ElementRef, type ReactNode, type RefObject } from "react";
import { Animated, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { useFloatJumps, useRegisterFloat, type FloatJump } from "@/lib/fab-registry";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

const SIZE = 48;
/** 沒有滑動多久後變半透明（杜杜龍 2026-12-10：2 秒），以及半透明的程度。 */
const IDLE_MS = 2000;
const IDLE_OPACITY = 0; // 杜杜龍 2026-12-13：完全隱藏（取代 2026-12-10 的 15% 半透明），隱藏時也按不到，不擋下面的按鈕
/** 頁面滑動時通知浮動鈕「醒來」（useScrollTop 的 onScroll 呼叫；不經過 React 重畫，滑動不會變慢）。 */
const wakers = new Set<() => void>();
function wakeFloats() {
  wakers.forEach((w) => w());
}
/** 右下角的位置：以前＋直徑 60、離右下各 space.lg，這組鈕對齊它的中線。2026-12-16 起＋也縮成 SIZE（杜杜龍），兩者共用 FLOAT_INSET 這個位置。 */
const FAB = 60;
const ALONE = space.lg + (FAB - SIZE) / 2;
/** 浮動鈕的大小、鈕與鈕的間距（＋往上移時用來算高度）。 */
export const FLOAT_SIZE = SIZE;
export const FLOAT_GAP = space.md;
export const FLOAT_INSET = ALONE;

/**
 * 全站「回到頁首」浮動鈕（杜杜龍 2026-12-10）：頁面往下捲一段後出現在右下角，按一下捲回最上面（封面）。
 * 位置固定在右下角（杜杜龍 2026-12-13 永久，取代 2026-12-10「疊在＋上方」）：有＋按鈕時，＋自己往上移到這組鈕的正上方
 * （features/course-edit/add-material-fab.tsx 讀 lib/fab-registry 的 visibleFloat），全站一致。
 * 2 秒沒有滑動、也沒有按，整組（含「留言」鈕）完全隱藏、點不到（杜杜龍 2026-12-13，取代半透明），一滑動就立刻出現。
 * 由 Screen（ui/screen.tsx）自動放，每一頁不用自己加；不用 Screen、自己做捲動的頁面用下面的 useScrollTop()。
 */
export function ScrollTopButton({ onPress, dir = "up" }: { onPress: () => void; /** 杜杜龍 2026-12-10：同一顆鈕，捲到上面時自動變成「往下」（到頁尾），往下捲後變回「回到頁首」。 */ dir?: "up" | "down" }) {
  const { c } = useTheme();
  const ref = useRef<ElementRef<typeof View>>(null);
  const fade = useRef(new Animated.Value(0)).current;
  const jumps = useFloatJumps();
  const [jump, setJump] = useState<FloatJump | null>(null);
  // 只顯示這一頁自己的跳轉鈕（杜杜龍 2026-12-10：留言鈕只出現在有留言板的頁面）：網頁版找得到 anchorId 在同一個頁面框裡才算。
  useLayoutEffect(() => {
    const host = (ref.current as unknown as HTMLElement | null)?.parentElement;
    const mine = (j: FloatJump) => !j.anchorId || Platform.OS !== "web" || !!host?.querySelector(`[id="${j.anchorId}"]`);
    setJump([...jumps].reverse().find(mine) ?? null);
  }, [jumps]);
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== "web" }).start();
  }, [fade]);
  // 杜杜龍 2026-12-13：2 秒沒滑動也沒按就完全隱藏（點不到，不擋內容），一滑動立刻出現。
  const idle = useRef(new Animated.Value(1)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dimmed = useRef(false);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const native = Platform.OS !== "web";
    const arm = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        dimmed.current = true;
        setHidden(true);
        Animated.timing(idle, { toValue: IDLE_OPACITY, duration: 300, useNativeDriver: native }).start();
      }, IDLE_MS);
    };
    const wake = () => {
      if (dimmed.current) {
        dimmed.current = false;
        setHidden(false);
        Animated.timing(idle, { toValue: 1, duration: 120, useNativeDriver: native }).start();
      }
      arm();
    };
    wakers.add(wake);
    arm();
    return () => {
      wakers.delete(wake);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [idle]);
  // 停下來時壓到「讚」就往左讓開（杜杜龍 2026-12-23）：會被壓到的鈕標記 data-float-avoid；滑動中和沒壓到時都在原本的右下角。
  const aside = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (Platform.OS !== "web") return;
    let t: ReturnType<typeof setTimeout> | undefined;
    let now = 0;
    const check = () => {
      const me = ref.current as unknown as HTMLElement | null;
      const r = me?.getBoundingClientRect();
      if (!me || !r || !r.width) return;
      let left = Infinity;
      for (const el of Array.from(me.parentElement?.querySelectorAll("[data-float-avoid]") ?? [])) {
        const b = el.getBoundingClientRect();
        if (b.width && b.right > r.left - 4 && b.left < r.right + 4 && b.bottom > r.top - 4 && b.top < r.bottom + 4) left = Math.min(left, b.left);
      }
      const x = left === Infinity ? 0 : Math.min(0, Math.round(left - 8 - r.right));
      if (x === now) return;
      now = x;
      Animated.timing(aside, { toValue: x, duration: 140, useNativeDriver: false }).start();
    };
    const later = () => {
      clearTimeout(t);
      t = setTimeout(check, 120);
    };
    wakers.add(later);
    later();
    return () => {
      wakers.delete(later);
      clearTimeout(t);
    };
  }, [aside, jump]);
  // 登記自己（lib/fab-registry）：＋按鈕看到這組鈕就往上移到它的正上方（杜杜龍 2026-12-13）。
  useRegisterFloat(ref, jump ? 2 : 1);
  return (
    <View ref={ref} pointerEvents={hidden ? "none" : "box-none"} style={styles.wrap}>
      <Animated.View style={{ opacity: Animated.multiply(fade, idle), gap: space.md, transform: [{ translateX: aside }] }} onTouchStart={wakeFloats} {...(Platform.OS === "web" ? { onPointerEnter: wakeFloats } : {})}>
        {/* 同一組的跳轉鈕（例如「留言」，杜杜龍 2026-12-10）：放在上下鈕的正上方，樣式完全一樣。 */}
        {jump ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={jump.label}
            hitSlop={6}
            onPress={jump.onPress}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.surface, borderColor: c.border }, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name={jump.icon as keyof typeof Ionicons.glyphMap} size={24} color={c.accent} />
          </Pressable>
        ) : null}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={dir === "up" ? "回到頁首" : "往下到頁尾"}
          hitSlop={6}
          onPress={onPress}
          style={({ pressed }) => [styles.btn, { backgroundColor: c.surface, borderColor: c.border }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name={dir === "up" ? "arrow-up" : "arrow-down"} size={26} color={c.accent} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // zIndex 19：在＋展開時的暗色背景（20）底下，＋選單打開時不會擋到。
  wrap: { position: "absolute", right: ALONE, bottom: ALONE, zIndex: 19 },
  btn: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
});

/** 往下捲超過多少才變成「回到頁首」；沒超過（在上面）而且下面還有內容＝「往下」。 */
const FAR = 320;
/** 離頁尾還有多少以上才算「下面還有內容」。 */
const MORE = 80;

/**
 * 「回到頁首／往下」的捲動接線（Screen 與自己做捲動的頁面共用）：
 * 把 scrollRef、onScroll、onContentSizeChange、onLayout 接到 ScrollView（記得 scrollEventThrottle），button 放在包住 ScrollView 的那一層（position 相對它）。
 * 杜杜龍 2026-12-10：同一顆鈕兩種功能——往下捲超過 320＝向上箭頭（回到頁首）；在上面、但下面還有內容＝向下箭頭（捲到頁尾）；整頁一個畫面放得下＝不顯示。
 */
export function useScrollTop(): {
  scrollRef: RefObject<ScrollViewInstance | null>;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onContentSizeChange: (w: number, h: number) => void;
  onLayout: (e: LayoutChangeEvent) => void;
  button: ReactNode;
} {
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const geo = useRef({ y: 0, content: 0, view: 0 });
  const [mode, setMode] = useState<"up" | "down" | null>(null);
  const modeRef = useRef<"up" | "down" | null>(null);
  const update = () => {
    const { y, content, view } = geo.current;
    const v = y > FAR ? "up" : view > 0 && content - view - y > MORE ? "down" : null;
    if (v !== modeRef.current) {
      modeRef.current = v;
      setMode(v);
    }
  };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const n = e.nativeEvent;
    geo.current = { y: n.contentOffset.y, content: n.contentSize?.height ?? geo.current.content, view: n.layoutMeasurement?.height ?? geo.current.view };
    update();
    wakeFloats();
  };
  // 杜杜龍 2026-12-11：網頁版把視窗拉得很長時，內容高度／可視高度會連續變動，
  // 在同一輪裡直接改狀態會連鎖重繪→React「更新次數過多」當機（錯誤 185）。
  // 內容與版面變動一律延後、合併成一次再判斷。
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const later = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { timer.current = null; update(); }, 60);
  };
  const onContentSizeChange = (_w: number, h: number) => {
    geo.current.content = h;
    later();
  };
  const onLayout = (e: LayoutChangeEvent) => {
    geo.current.view = e.nativeEvent.layout.height;
    later();
  };
  const button = mode ? (
    <ScrollTopButton dir={mode} onPress={() => (mode === "up" ? scrollRef.current?.scrollTo({ y: 0, animated: true }) : scrollRef.current?.scrollToEnd({ animated: true }))} />
  ) : null;
  return { scrollRef, onScroll, onContentSizeChange, onLayout, button };
}
