import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useLayoutEffect, useRef, useState, type ElementRef, type ReactNode, type RefObject } from "react";
import { Animated, Platform, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent, type ScrollViewInstance } from "react-native";
import { useFabVersion, visibleFab } from "@/lib/fab-registry";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";

const SIZE = 48;
/** 右下角＋按鈕的大小與位置（features/course-edit/add-material-fab.tsx：直徑 60、離右下各 space.lg）。 */
const FAB = 60;
const ALONE = space.lg + (FAB - SIZE) / 2;

/**
 * 全站「回到頁首」浮動鈕（杜杜龍 2026-12-10）：頁面往下捲一段後出現在右下角，按一下捲回最上面（封面）。
 * 有＋按鈕＝疊在＋的正上方（＋的位置不動）；沒有＋（沒有權限看到）＝放在＋原本的位置。
 * 由 Screen（ui/screen.tsx）自動放，每一頁不用自己加；不用 Screen、自己做捲動的頁面用下面的 useScrollTop()。
 */
export function ScrollTopButton({ onPress }: { onPress: () => void }) {
  const { c } = useTheme();
  const ref = useRef<ElementRef<typeof View>>(null);
  const fabs = useFabVersion();
  const [pos, setPos] = useState({ right: ALONE, bottom: ALONE });
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== "web" }).start();
  }, [fade]);
  useLayoutEffect(() => {
    const place = () => {
      const fab = visibleFab();
      if (!fab) return setPos({ right: ALONE, bottom: ALONE });
      if (fab === "some") return setPos({ right: ALONE, bottom: space.lg + FAB + space.md });
      // 網頁：量＋按鈕實際的位置，對齊它的中線、放在它上方（＋展開選單時外框會變高，所以用底邊往上 60 當＋的頂端）。
      const box = (ref.current as unknown as HTMLElement | null)?.parentElement?.getBoundingClientRect();
      if (!box) return;
      const fabTop = fab.bottom - FAB;
      const fabMid = fab.right - FAB / 2;
      setPos({ right: Math.round(box.right - fabMid - SIZE / 2), bottom: Math.round(box.bottom - fabTop + space.md) });
    };
    place();
    if (Platform.OS !== "web" || typeof window === "undefined") return;
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [fabs]);
  return (
    <View ref={ref} pointerEvents="box-none" style={[styles.wrap, pos]}>
      <Animated.View style={{ opacity: fade }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="回到頁首"
          hitSlop={6}
          onPress={onPress}
          style={({ pressed }) => [styles.btn, { backgroundColor: c.surface, borderColor: c.border }, pressed && { opacity: 0.8 }]}
        >
          <Ionicons name="arrow-up" size={26} color={c.accent} />
        </Pressable>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // zIndex 19：在＋展開時的暗色背景（20）底下，＋選單打開時不會擋到。
  wrap: { position: "absolute", zIndex: 19 },
  btn: { width: SIZE, height: SIZE, borderRadius: SIZE / 2, borderWidth: 1, alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOpacity: 0.2, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 5 },
});

/** 往下捲超過多少才出現「回到頁首」鈕。 */
const FAR = 320;

/**
 * 「回到頁首」的捲動接線（Screen 與自己做捲動的頁面共用，例如我的書櫃）：
 * 把 scrollRef、onScroll 接到 ScrollView（記得 scrollEventThrottle），button 放在包住 ScrollView 的那一層（position 相對它）。
 */
export function useScrollTop(): { scrollRef: RefObject<ScrollViewInstance | null>; onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void; button: ReactNode } {
  const scrollRef = useRef<ScrollViewInstance | null>(null);
  const [far, setFar] = useState(false);
  const farRef = useRef(false);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const v = e.nativeEvent.contentOffset.y > FAR;
    if (v !== farRef.current) {
      farRef.current = v;
      setFar(v);
    }
  };
  const button = far ? <ScrollTopButton onPress={() => scrollRef.current?.scrollTo({ y: 0, animated: true })} /> : null;
  return { scrollRef, onScroll, button };
}
