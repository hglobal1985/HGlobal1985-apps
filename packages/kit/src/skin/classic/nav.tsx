/** 分頁列：手機在底部（深綠底、目前分頁是黃色膠囊），平板橫式和電腦在左邊。 */
import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useReducedMotion } from "../../theme/device";
import { useTheme } from "../../theme/theme.tsx";
import { navHeight, shadow, sideWidth } from "../../theme/tokens.ts";
import { CountPill } from "../../ui/count-pill.tsx";
import { Icon } from "../../ui/icon";
import { Press } from "../../ui/press";
import { Text } from "../../ui/text.tsx";
import { AppMark } from "../../ui/top-bar.tsx";
import type { NavProps, NavTab } from "../types.ts";

export function Nav(props: NavProps) {
  return props.place === "side" ? <Side {...props} /> : <Bottom {...props} />;
}

function Bottom({ tabs, now, onPick }: NavProps) {
  const { c, sz } = useTheme();
  const safe = useSafeAreaInsets();
  return (
    <View role="tablist" style={{ flexDirection: "row", backgroundColor: c.navBar, boxShadow: shadow.nav, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }}>
      {tabs.map((t) => (
        <Tab key={t.key} tab={t} on={t.key === now} onPick={onPick} height={sz(navHeight)} />
      ))}
    </View>
  );
}
function Tab({ tab, on, onPick, height }: { tab: NavTab; on: boolean; onPick: NavProps["onPick"]; height: number }) {
  const { c } = useTheme();
  const still = useReducedMotion();
  const pop = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (!on || still) return pop.setValue(on ? 1 : 0);
    pop.setValue(0.6);
    Animated.spring(pop, { toValue: 1, friction: 5, tension: 180, useNativeDriver: true }).start();
  }, [on, still, pop]);
  const ink = on ? c.navPillText : c.navText;
  return (
    <Press role="tab" aria-selected={on} label={tab.badge ? `${tab.label}，${tab.badge} 則新的` : tab.label} squeeze="none" onPress={() => onPick(tab)} style={{ flex: 1, height, alignItems: "center", justifyContent: "center", gap: 2 }}>
      {on ? <Animated.View style={{ position: "absolute", top: 5, bottom: 5, left: 8, right: 8, borderRadius: 14, backgroundColor: c.navPill, transform: [{ scale: pop }] }} /> : null}
      <Icon name={tab.icon} size={26} color={ink} />
      <Text variant="tiny" lines={1} style={{ color: ink }}>
        {tab.label}
      </Text>
      {tab.badge ? (
        <View style={{ position: "absolute", top: 4, left: "56%" }}>
          <CountPill count={tab.badge} tone="danger" small />
        </View>
      ) : null}
    </Press>
  );
}

function Side({ tabs, now, onPick, foot }: NavProps) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  return (
    <View style={{ width: sideWidth, backgroundColor: c.bar, borderRightWidth: 1, borderRightColor: c.border, paddingTop: safe.top + sp(14), paddingBottom: safe.bottom + sp(12), paddingHorizontal: sp(12), gap: sp(6) }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(6), paddingBottom: sp(12) }}>
        <AppMark size={38} />
        <Text variant="headline" lines={2} style={{ flex: 1 }}>
          寰宇行動大學
        </Text>
      </View>
      <View role="tablist" aria-orientation="vertical" style={{ gap: sp(4) }}>
        {tabs.map((t) => {
          const on = t.key === now;
          return (
            <Press key={t.key} role="tab" aria-selected={on} squeeze="row" onPress={() => onPick(t)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(50), paddingHorizontal: sp(12), borderRadius: 14, backgroundColor: on ? c.navPill : undefined }}>
              <Icon name={t.icon} size={24} color={on ? c.navPillText : c.accentText} />
              <Text bold lines={1} style={{ flex: 1, color: on ? c.navPillText : c.text }}>
                {t.label}
              </Text>
              {t.badge ? <CountPill count={t.badge} tone="danger" small /> : null}
            </Press>
          );
        })}
      </View>
      <View style={{ flex: 1 }} />
      {foot}
    </View>
  );
}
