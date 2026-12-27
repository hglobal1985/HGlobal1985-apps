/**
 * 全站的外框：手機的分頁列在底部，平板橫式和電腦在左邊；中間是頁面。每一頁都在它裡面，所以走到哪都看得到分頁列。
 * 這裡不可以引用任何一區的程式（第一次下載會變大），各區要放東西進來用 slots.ts。
 */
import { usePathname } from "expo-router";
import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { go, warmData, warmPage } from "@kit/layers";
import { SkinPart, type NavTab } from "@kit/skin";
import { BoxWidth, Insets, useLayout, useSetFloor, useTheme } from "@kit/theme";
import { useNavFit } from "@kit/theme/nav-fit.ts";
import { sideWidth } from "@kit/theme/tokens.ts";
import { useVisible } from "@kit/theme/visible";
import type { IconName } from "@kit/ui";
import { TABS, type TabKey } from "@shared/routes.ts";
import { useBars } from "./bars.tsx";
import { SideFoot } from "./side-foot.tsx";
import { handOver } from "./hand-over";
import { paintTop, paintUnder } from "./under";
import { aways, badges, dock, full, tabNow } from "./slots.ts";
import { toTab } from "./to-tab.ts";
import { isAlone, litTab } from "./where.ts";

const ICONS: Record<TabKey, IconName> = { home: "home", find: "search", reels: "play-circle", chat: "chatbubble-ellipses", me: "person-circle" };

export function Frame({ children }: { children: ReactNode }) {
  const { c } = useTheme();
  const { height } = useNavFit();
  const safe = useSafeAreaInsets();
  const bars = useBars();
  const l = useLayout();
  const path = usePathname();
  // 只看「亮哪一顆」：換分頁時 tabNow 也會變，可是亮的那一顆已經對了，不用整個外框再畫一次。
  const now = tabNow.use((from) => litTab(path, from));
  const wanted = full.use((f) => f.length > 0);
  const { typing } = useVisible();
  const mini = dock.use();
  const counts = badges.use();
  const moved = aways.use();
  const alone = isAlone(path) || wanted;
  const side = l.side && !alone;
  // 打字時鍵盤已經佔掉半個畫面，分頁列先收起來。
  const bottom = !l.side && !alone && !typing;
  useSetFloor(height + safe.bottom, bottom);
  useEffect(() => paintUnder(bottom ? c.navBar : c.background), [bottom, c]);
  // 過節開始、結束，自己換回經典校園，切換深淺色：最上面那一條都跟著變。
  useEffect(() => paintTop(c.navBar), [c]);
  const tabs: NavTab[] = TABS.map((t) => ({ key: t.key, label: t.label, icon: ICONS[t.key], href: t.path, badge: counts[t.key], away: t.key === now && (path !== t.path || !!moved[t.key]) }));
  const here = useRef(path);
  useLayoutEffect(() => {
    here.current = path;
  }, [path]);
  // 手指碰到就先抓那一頁要的，放開時多半已經到了。
  const touch = useCallback((t: NavTab) => {
    void warmPage(t.href);
    warmData(t.href);
  }, []);
  const pick = useCallback((t: NavTab) => toTab(t.key as TabKey, here.current), []);
  useEffect(handOver, []);
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.background }}>
      {side ? <SkinPart part="nav" tabs={tabs} now={now} onPick={pick} onTouch={touch} place="side" foot={(ink) => <SideFoot onOpen={go} ink={ink} />} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {bars}
        <BoxWidth.Provider value={side ? l.width - sideWidth : null}>
          <Insets {...(side ? { left: 0 } : {})} {...(bottom ? { bottom: 0 } : {})} {...(bars ? { top: 0 } : {})}>
            <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
            {mini && path !== "/" && !alone ? mini : null}
          </Insets>
        </BoxWidth.Provider>
        {bottom ? <SkinPart part="nav" tabs={tabs} now={now} onPick={pick} onTouch={touch} place="bottom" /> : null}
      </View>
    </View>
  );
}
