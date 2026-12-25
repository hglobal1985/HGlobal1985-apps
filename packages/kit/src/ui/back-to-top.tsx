/** 往下捲一段後右下角出現的「回到最上面」；停兩秒沒捲就淡掉，不擋內容。 */
import { useEffect, useState, type RefObject } from "react";
import { View, type ScrollViewInstance } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { shadow } from "../theme/tokens.ts";
import { Icon } from "./icon";
import { Press } from "./press";
import { useScrollBoxValue } from "./scroll-box.ts";

export function BackToTop({ show, box, lift }: { show: boolean; box: RefObject<ScrollViewInstance | null>; /** 右下角有 ＋：往上移一格。 */ lift?: boolean }) {
  const { c, sz, sp } = useTheme();
  const scroll = useScrollBoxValue();
  const [awake, setAwake] = useState(false);
  useEffect(() => {
    if (!show || !scroll) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const off = scroll.listen(() => {
      setAwake(true);
      clearTimeout(t);
      t = setTimeout(() => setAwake(false), 2000);
    });
    return () => (clearTimeout(t), off());
  }, [show, scroll]);
  if (!show || !awake) return null;
  return (
    <View {...({ dataSet: { in: "pop" } } as object)} style={{ position: "absolute", right: sp(16), bottom: sp(16) + (lift ? sz(72) : 0) }}>
      <Press label="回到最上面" onPress={() => box.current?.scrollTo({ y: 0, animated: true })} style={{ width: sz(48), height: sz(48), borderRadius: 999, alignItems: "center", justifyContent: "center", backgroundColor: c.surface, borderWidth: 1, borderColor: c.border, boxShadow: shadow.float }}>
        <Icon name="arrow-up" size={24} color={c.accentText} />
      </Press>
    </View>
  );
}
