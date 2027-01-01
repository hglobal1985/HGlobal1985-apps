/**
 * 管理中心每一頁的底。
 *   <AdminScreen code="media-tr" onRefresh={reload}>…</AdminScreen>
 * 給 code（登記在 packages/shared/src/pages 的代碼）：標題、「？」說明、同一個房間其他頁的切換、有沒有權限，都自動處理。
 * 設定太長、一個畫面放不下的頁，裡面的每一塊（FormBlock）一打開都先收起來（kit 的 AutoFold）。
 * 沒登記的頁（房間的第一頁）自己給 title。其他參數和 Screen 一樣。
 */
import { usePathname } from "expo-router";
import { useRef, useState, type ReactNode } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { go, pressBack } from "@kit/layers";
import { useViewer } from "@kit/session";
import { shadow, useLayout, useTheme } from "@kit/theme";
import { AutoFold, CountPill, EmptyState, Icon, IconButton, Press, Screen, SoundKey, Text, type IconName, type ScreenProps } from "@kit/ui";
import { canPage, pageOf, ROOMS } from "@shared/pages/index.ts";
import { TABS } from "@shared/routes.ts";
import { tabNow } from "@/shell/slots.ts";
import { useRail } from "./rail.tsx";
import { pagesIn, roomPath } from "./rooms.ts";
import { panel } from "./slots.ts";
import { leaveAdmin } from "./to-room.ts";

export type AdminScreenProps = Omit<ScreenProps, "title" | "bar" | "root" | "leading" | "subtitle"> & {
  code?: string;
  title?: string;
  sub?: string;
  /** 標題旁邊的數字。 */
  count?: number;
  /** 房間的第一頁：手機左上角是「回前台」，不是返回。 */
  home?: boolean;
};
export function AdminScreen({ code, title, sub, count, home, up, right, top, children, width = "wide", ...rest }: AdminScreenProps) {
  const viewer = useViewer();
  const page = code ? pageOf(code) : undefined;
  const room = page && ROOMS.find((r) => r.key === page.room);
  const no = !!code && !canPage(viewer, code);
  const name = title ?? page?.title ?? "管理中心";
  const family = page ? pagesIn(page.room, viewer) : [];
  // 房間的第一頁自己就是那個房間的網址：再往上就是「今天」。
  const parent = up ?? (page && page.path !== roomPath(page.room) ? roomPath(page.room) : "/admin");
  return (
    <Screen
      {...rest}
      title={name}
      width={width}
      up={parent}
      bar={
        <Head title={name} sub={sub} count={count} hint={page?.hint} home={home} up={parent} right={right}>
          {family.length > 1 ? <Family list={family} now={page!.code} label={room?.label ?? ""} /> : null}
          {top}
        </Head>
      }
    >
      {no ? <EmptyState icon="lock-closed" title="這一頁不是你的職務在用" body="需要的話，請跟杜杜龍說一聲。" /> : <AutoFold>{children}</AutoFold>}
    </Screen>
  );
}
/** 圓形白按鈕。 */
function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { c, sz } = useTheme();
  return (
    <Press label={label} onPress={onPress} style={{ width: sz(46), height: sz(46), borderRadius: 999, backgroundColor: c.surface, alignItems: "center", justifyContent: "center", boxShadow: shadow.card }}>
      <Icon name={icon} size={22} />
    </Press>
  );
}
function Head({ title, sub, count, hint, home, up, right, children }: { title: string; sub?: string; count?: number; hint?: string; home?: boolean; up: string; right?: ReactNode; children?: ReactNode }) {
  const { c, fs, sz, sp } = useTheme();
  const { large, gutter, width: wide } = useLayout();
  const rail = useRail();
  const safe = useSafeAreaInsets();
  const from = tabNow.use();
  const [help, setHelp] = useState(false);
  // 手機：一行放不下就把字縮小一點；縮到 19 還放不下（標題太長、字放很大），標題自己排一行，放在按鈕下面。
  const fit = (room: number) => Math.min(29, Math.floor(room / title.length / (fs(100) / 100)));
  const rest = wide - 32 - (hint ? sz(48) : 0) - (count ? sz(40) : 0);
  const beside = fit(rest - sz(home ? 108 : 58) - (rail ? 0 : sz(58) + sz(48) - sp(6)) - (right ? sz(60) : 0));
  const under = !large && beside < 19;
  const size = large ? 29 : Math.max(19, under ? fit(rest) : beside);
  const words = (
    <View style={under ? null : { flex: 1, minWidth: 0 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
        <Text role="heading" aria-level={1} bold style={{ fontSize: size, lineHeight: Math.round(size * 1.28), flexShrink: 1 }}>
          {title}
        </Text>
        {count ? <CountPill count={count} tone="danger" /> : null}
        {hint ? (
          // 按得到的範圍照樣是 48，只是不把標題列撐高。
          <View style={{ marginVertical: -8, marginLeft: -sp(8) }}>
            <IconButton icon="help-circle-outline" label="這一頁是做什麼的" color={c.textMuted} onPress={() => setHelp(!help)} />
          </View>
        ) : null}
      </View>
      {sub ? (
        <Text variant="callout" tone="muted" lines={2}>
          {sub}
        </Text>
      ) : null}
    </View>
  );
  return (
    <View style={{ paddingTop: safe.top + sp(large ? 6 : 10), paddingBottom: sp(8), paddingHorizontal: large ? gutter : sp(16), backgroundColor: large ? undefined : c.background, gap: sp(8) }}>
      <View {...(rail ? null : ({ dataSet: { bar: "top" } } as object))} style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(48) }}>
        {!home ? (
          <Round icon="ph-arrow-left-bold" label="返回" onPress={() => pressBack(up)} />
        ) : large ? null : (
          <Press label="回前台" onPress={() => leaveAdmin(TABS.find((t) => t.key === from)?.path ?? null)} style={{ flexDirection: "row", alignItems: "center", gap: 6, height: sz(46), paddingHorizontal: sp(12), borderRadius: 999, backgroundColor: c.surface, boxShadow: shadow.card }}>
            <Icon name="ph-arrow-u-up-left-bold" size={18} />
            <Text variant="callout" bold>
              回前台
            </Text>
          </Press>
        )}
        {under ? <View style={{ flex: 1 }} /> : words}
        {right}
        {rail ? null : (
          <>
            <Round icon="ph-magnifying-glass-bold" label="找東西" onPress={() => panel.set("find")} />
            {/* 和前台的工具列同一個位置：離右邊 6。 */}
            <View style={{ marginLeft: -sp(8), marginRight: -sp(10) }}>
              <SoundKey />
            </View>
          </>
        )}
      </View>
      {under ? words : null}
      {help && hint ? (
        <Text variant="callout" {...({ dataSet: { in: "pop" } } as object)} style={{ backgroundColor: c.accentSoft, padding: sp(12), borderRadius: 14 }}>
          {hint}
        </Text>
      ) : null}
      {children}
    </View>
  );
}
/** 同一個房間的其他頁：一排左右滑，按了直接換過去。 */
function Family({ list, now, label }: { list: ReturnType<typeof pagesIn>; now: string; label: string }) {
  const { c, sz, sp } = useTheme();
  const path = usePathname();
  const box = useRef<ScrollViewInstance>(null);
  return (
    <ScrollView ref={box} horizontal showsHorizontalScrollIndicator={false} role="tablist" aria-label={label} style={{ marginHorizontal: -sp(4) }} contentContainerStyle={{ gap: sp(8), paddingHorizontal: sp(4) }}>
      {list.map((p) => {
        const on = p.code === now;
        return (
          <Press
            key={p.code}
            role="tab"
            aria-selected={on}
            // 現在這一頁排在後面時，自己捲到看得到的地方。
            onLayout={on ? (e) => box.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - sp(60)), animated: false }) : undefined}
            onPress={() => (on || path === p.path ? undefined : go(p.path, "replace"))}
            style={{ height: sz(38), paddingHorizontal: sp(16), borderRadius: 999, justifyContent: "center", backgroundColor: on ? c.ink : c.surface }}
          >
            <Text variant="callout" bold lines={1} style={{ color: on ? c.onInk : c.textMuted }}>
              {p.title}
            </Text>
          </Press>
        );
      })}
    </ScrollView>
  );
}
