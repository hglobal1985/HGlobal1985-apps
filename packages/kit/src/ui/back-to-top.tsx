/** 右下角同一顆鈕：在上面時是「到最下面」，往下捲一段後變成「回到最上面」。有在捲才出現，停兩秒就收起來，不擋內容。 */
import { useEffect, useState, type RefObject } from "react";
import { View, type ScrollViewInstance } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { useScrollBoxValue } from "./scroll-box.ts";

/** 捲到哪裡該出現哪一種；整頁一個畫面放得下就都不用。 */
export const wayOf = (y: number, left: number): "up" | "down" | null => (y > 320 ? "up" : left > 80 ? "down" : null);

export function BackToTop({ way, box, lift }: { way: "up" | "down" | null; box: RefObject<ScrollViewInstance | null>; /** 右下角有 ＋：往上移一格。 */ lift?: boolean }) {
  const { c, sz, sp } = useTheme();
  const scroll = useScrollBoxValue();
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!scroll) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = scroll.listen(() => {
      setAwake(true);
      clearTimeout(t);
      t = setTimeout(() => setAwake(false), 2000);
    });
    return () => (clearTimeout(t), off());
  }, [scroll]);
  if (!way || !awake) return null;
  return (
    <View {...({ dataSet: { in: "pop" } } as object)} style={{ position: "absolute", right: sp(16), bottom: sp(16) + (lift ? sz(72) : 0) }}>
      <Press label={way === "up" ? "回到最上面" : "到最下面"} onPress={() => (way === "up" ? box.current?.scrollTo({ y: 0, animated: true }) : box.current?.scrollToEnd({ animated: true }))} style={{ width: sz(48), height: sz(48), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, boxShadow: shadow.float }}>
        <Icon name={way === "up" ? "arrow-up" : "arrow-down"} size={24} color={c.accentText} />
      </Press>
    </View>
  );
}
