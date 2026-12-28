/** 左右可以滑的一排：放不下的時候兩邊出現箭頭，看得出可以滑，電腦也能用滑鼠點（杜杜龍 2026-12-28）。 */
import { useRef, useState, type ReactNode } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press } from "@kit/ui";

export function Arrows({ children, edge = 0 }: { children: ReactNode; /** 左右兩邊留的空白。 */ edge?: number }) {
  const { c, sp, sz } = useTheme();
  const box = useRef<ScrollViewInstance>(null);
  const at = useRef(0);
  const [room, setRoom] = useState(0);
  const [wide, setWide] = useState(0);
  const [more, setMore] = useState(false);
  const move = (way: number) => box.current?.scrollTo({ x: Math.max(0, at.current + way * Math.max(120, room * 0.8)), animated: true });
  const arrow = (way: number) => (
    <Press label={way < 0 ? "往左看" : "往右看"} onPress={() => move(way)} style={{ width: sz(32), minHeight: sz(44), alignItems: "center", justifyContent: "center", borderRadius: 16, backgroundColor: c.surface }}>
      <Icon name={way < 0 ? "chevron-back" : "chevron-forward"} size={20} color={c.text} />
    </Press>
  );
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: sp(6), paddingHorizontal: edge }}
      // 量整排（箭頭出不出現都一樣寬），才不會一直閃。
      onLayout={(e) => {
        setRoom(e.nativeEvent.layout.width - edge * 2);
        setMore(wide > e.nativeEvent.layout.width - edge * 2 + 1);
      }}
    >
      {more ? arrow(-1) : null}
      <ScrollView
        ref={box}
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        scrollEventThrottle={32}
        onScroll={(e) => void (at.current = e.nativeEvent.contentOffset.x)}
        onContentSizeChange={(w) => {
          setWide(w);
          setMore(w > room + 1);
        }}
        contentContainerStyle={{ gap: sp(8) }}
      >
        {children}
      </ScrollView>
      {more ? arrow(1) : null}
    </View>
  );
}
