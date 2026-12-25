/**
 * 全站的外框：手機的分頁列在底部，平板橫式和電腦在左邊；中間是頁面。每一頁都在它裡面，所以走到哪都看得到分頁列。
 * 這裡不可以引用任何一區的程式（第一次下載會變大），各區要放東西進來用 slots.ts。
 */
import { usePathname } from "expo-router";
import { useEffect, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { go } from "@kit/layers";
import { SkinPart, type NavTab } from "@kit/skin";
import { BoxWidth, Insets, useLayout, useSetFloor, useTheme } from "@kit/theme";
import { navHeight, sideWidth } from "@kit/theme/tokens.ts";
import { useVisible } from "@kit/theme/visible";
import type { IconName } from "@kit/ui";
import { TABS, type TabKey } from "@shared/routes.ts";
import { useBars } from "./bars.tsx";
import { SideFoot } from "./side-foot.tsx";
import { aways, badges, dock, full, loadingPages, tabNow } from "./slots.ts";
import { firstPaint } from "./start";
import { toTab } from "./to-tab.ts";
import { isAlone, litTab } from "./where.ts";

const ICONS: Record<TabKey, IconName> = { home: "home", find: "search", reels: "play-circle", chat: "chatbubble-ellipses", me: "person-circle" };

export function Frame({ children }: { children: ReactNode }) {
  const { c, sz } = useTheme();
  const safe = useSafeAreaInsets();
  const bars = useBars();
  const l = useLayout();
  const path = usePathname();
  const from = tabNow.use();
  const wanted = full.use((f) => f.length > 0);
  const { bottom: keyboard } = useVisible();
  const mini = dock.use();
  const counts = badges.use();
  const moved = aways.use();
  const alone = isAlone(path) || wanted;
  const side = l.side && !alone;
  // 打字時鍵盤已經佔掉半個畫面，分頁列先收起來。
  const bottom = !l.side && !alone && keyboard < 80;
  useSetFloor(sz(navHeight) + safe.bottom, bottom);
  const now = litTab(path, from);
  const tabs: NavTab[] = TABS.map((t) => ({ key: t.key, label: t.label, icon: ICONS[t.key], href: t.path, badge: counts[t.key], away: t.key === now && (path !== t.path || !!moved[t.key]) }));
  const pick = (t: NavTab) => toTab(t.key as TabKey, path);
  const busy = loadingPages.use();
  useEffect(() => {
    if (!busy) firstPaint();
  }, [busy]);
  return (
    <View style={{ flex: 1, flexDirection: "row", backgroundColor: c.background }}>
      {side ? <SkinPart part="nav" tabs={tabs} now={now} onPick={pick} place="side" foot={<SideFoot onOpen={go} />} /> : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        {bars}
        <BoxWidth.Provider value={side ? l.width - sideWidth : null}>
          <Insets {...(side ? { left: 0 } : {})} {...(bottom ? { bottom: 0 } : {})} {...(bars ? { top: 0 } : {})}>
            <View style={{ flex: 1, minHeight: 0 }}>{children}</View>
            {mini && path !== "/" && !alone ? mini : null}
          </Insets>
        </BoxWidth.Provider>
        {bottom ? <SkinPart part="nav" tabs={tabs} now={now} onPick={pick} place="bottom" /> : null}
      </View>
    </View>
  );
}
