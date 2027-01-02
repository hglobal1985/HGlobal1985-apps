/** 分頁列：手機在底部（深綠底、目前分頁是黃色膠囊），平板橫式和電腦在左邊。 */
import { memo, type ReactNode } from "react";
import { View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLayout } from "../../theme/layout.ts";
import { useTheme } from "../../theme/theme.tsx";
import { useNavFit } from "../../theme/nav-fit.ts";
import { shadow, sideWidth } from "../../theme/tokens.ts";
import { CountPill } from "../../ui/count-pill.tsx";
import { fitLine } from "../../ui/fit-line.ts";
import { Icon } from "../../ui/icon";
import { Press } from "../../ui/press";
import { Text } from "../../ui/text.tsx";
import { AppMark } from "../../ui/app-mark";
import type { NavProps, NavTab } from "../types.ts";

/** 別款佈景可以改的：bar 底部那一條的底圖；side 左邊那一整條的底色和裝飾、ink 上面的字；pin 掛在亮著的那一顆上的小東西（k＝現在要放大幾倍，手機是 1，平板、電腦比較大：寬高和位置都要乘；place＝在下面還是左邊）；plain＝數字用白底（底色本來就是紅的）。 */
export type NavDeco = { bar?: ViewStyle; side?: (top: number) => ViewStyle; ink?: string; pin?: (k: number, place: NavProps["place"]) => ReactNode; plain?: boolean };
export function Nav(props: NavProps & { deco?: NavDeco }) {
  return props.place === "side" ? <Side {...props} /> : <Bottom {...props} />;
}

function Bottom({ tabs, now, onPick, onTouch, deco }: NavProps & { deco?: NavDeco }) {
  const { c } = useTheme();
  const { width } = useLayout();
  const { height, bar, text: tx, pin } = useNavFit();
  const safe = useSafeAreaInsets();
  // 每一格的字一樣大：照最長的那個（短影音）算，字放到最大也不會被切掉。
  const text = Math.min(...tabs.map((t) => fitLine(t.label, width / tabs.length - 22, 12 * tx, 10)));
  return (
    <View role="tablist" style={[{ flexDirection: "row", backgroundColor: c.navBar, boxShadow: shadow.nav, paddingBottom: safe.bottom, paddingLeft: safe.left, paddingRight: safe.right }, deco?.bar]}>
      {tabs.map((t) => (
        <Tab key={t.key} tab={t} on={t.key === now} onPick={onPick} onTouch={onTouch} height={height} bar={bar} pin={pin} text={text} deco={deco} />
      ))}
    </View>
  );
}
type TabProps = Pick<NavProps, "onPick" | "onTouch"> & { tab: NavTab; on: boolean; height: number; bar: number; pin: number; text: number; deco?: NavDeco };
/** 換頁時外框每次都給一組新的分頁資料；內容一樣就不重畫，換頁才會快。 */
const same = (a: TabProps, b: TabProps): boolean => a.on === b.on && a.onPick === b.onPick && a.onTouch === b.onTouch && a.height === b.height && a.bar === b.bar && a.pin === b.pin && a.text === b.text && a.deco === b.deco && (["key", "label", "icon", "badge", "away"] as const).every((k) => a.tab[k] === b.tab[k]);
const Tab = memo(function Tab({ tab, on, onPick, onTouch, height, bar, pin, text, deco }: TabProps) {
  const { c } = useTheme();
  const ink = on ? c.navPillText : c.navText;
  return (
    <Press role="tab" aria-selected={on} label={`${tab.label}${tab.badge ? `，${tab.badge} 則新的` : ""}${tab.away ? "，再按一次回到第一頁" : ""}`} squeeze="none" onPressIn={() => onTouch?.(tab)} onPress={() => onPick(tab)} style={{ flex: 1, height, alignItems: "center", justifyContent: "center", gap: 2 }}>
      {/* 黃色膠囊：換過來時彈一下（theme/kit.css 的 pill）。 */}
      {on ? <View {...({ dataSet: { in: "pill" } } as object)} style={{ position: "absolute", top: 5, bottom: 5, left: 8, right: 8, borderRadius: 14, backgroundColor: c.navPill }} /> : null}
      {on ? deco?.pin?.(pin, "bottom") : null}
      <Icon name={tab.icon} size={26 * bar} fixed color={ink} />
      <Text variant="tiny" fixed lines={1} style={{ color: ink, fontSize: text }}>
        {tab.label}
      </Text>
      {tab.badge ? (
        <View style={{ position: "absolute", top: 4, ...(tab.away ? { right: "56%" } : { left: "56%" }) }}>
          <CountPill count={tab.badge} tone={deco?.plain ? "plain" : "danger"} small px={18 * pin} />
        </View>
      ) : null}
      {tab.away ? (
        <View style={{ position: "absolute", top: 3, right: 5, width: 21 * pin, height: 21 * pin, borderRadius: 99, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.navBar, backgroundColor: c.navText }}>
          <Icon name="arrow-undo" size={12 * pin} fixed color={c.navBar} />
        </View>
      ) : null}
    </Press>
  );
}, same);

const APP = "寰宇行動大學";
function Side({ tabs, now, onPick, onTouch, foot, deco }: NavProps & { deco?: NavDeco }) {
  const { c, sp, sz, fs } = useTheme();
  const { bar, text, pin } = useNavFit();
  const safe = useSafeAreaInsets();
  const ink = deco?.ink;
  // 名稱一行放得下就好，不折成兩行；伺服器先畫的那一份（stage/view/css.ts）照同一個算法。
  const name = fitLine(APP, sideWidth - 1 - sp(46) - sz(38), fs(17), 12);
  const back = 18 * Math.min(pin, bar);
  // 每一格的字一樣大：最長的那個（短影音）加上返回箭頭也要放得下。
  const room = sideWidth - 1 - sp(12) * 5 - 24 * bar - back + sp(4);
  const size = Math.min(...tabs.map((t) => fitLine(t.label, room, 16 * text, 14)));
  return (
    <View style={[{ width: sideWidth, backgroundColor: c.bar, borderRightWidth: 1, borderRightColor: c.border, paddingTop: safe.top + sp(14), paddingBottom: safe.bottom + sp(12), paddingHorizontal: sp(12), gap: sp(6) }, deco?.side?.(safe.top)]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(6), paddingBottom: sp(12) }}>
        <AppMark size={38} />
        <Text variant="headline" fixed lines={1} style={{ flex: 1, fontSize: name, lineHeight: name * 1.4, color: ink ?? c.text }}>
          {APP}
        </Text>
      </View>
      <View role="tablist" aria-orientation="vertical" style={{ gap: sp(4) }}>
        {tabs.map((t) => {
          const on = t.key === now;
          return (
            <Press key={t.key} role="tab" aria-selected={on} squeeze="row" onPressIn={() => onTouch?.(t)} onPress={() => onPick(t)} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: 50 * bar, paddingHorizontal: sp(12), borderRadius: 14, backgroundColor: on ? c.navPill : undefined }}>
              {on ? deco?.pin?.(pin, "side") : null}
              <View>
                <Icon name={t.icon} size={24 * bar} fixed color={on ? c.navPillText : (ink ?? c.accentText)} />
                {/* 數字和返回箭頭都有時，數字掛在圖示上，字才不會被切掉。 */}
                {t.badge && t.away ? (
                  <View style={{ position: "absolute", left: "55%", top: -7 * bar }}>
                    <CountPill count={t.badge} tone={deco?.plain ? "plain" : "danger"} small px={15 * pin} />
                  </View>
                ) : null}
              </View>
              <Text bold fixed lines={1} style={{ flex: 1, fontSize: size, lineHeight: size * 1.5, color: on ? c.navPillText : (ink ?? c.text) }}>
                {t.label}
              </Text>
              {t.away ? (
                <View style={{ marginLeft: -sp(12), marginRight: -sp(4) }}>
                  <Icon name="arrow-undo" size={back} fixed color={c.navPillText} />
                </View>
              ) : t.badge ? (
                <View style={{ marginLeft: -sp(6), marginRight: -sp(4) }}>
                  <CountPill count={t.badge} tone={deco?.plain ? "plain" : "danger"} small px={18 * pin} />
                </View>
              ) : null}
            </Press>
          );
        })}
      </View>
      <View style={{ flex: 1 }} />
      {foot?.(ink)}
    </View>
  );
}
