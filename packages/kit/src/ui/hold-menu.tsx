/**
 * 長按跳出來的功能表：最上面一顆大按鈕、下面一排圓的、再下面小的。雲端檔案、LINE頻道、放大看照片（相簿、海報、課表、聊天的圖）全部是這一個（杜杜龍 2026-12-30）。
 * 每一項永遠都在，不能用的灰色、按了說原因。要多一項就加在 items，不可以在畫面裡自己另排。
 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { Button } from "./button.tsx";
import { flashText } from "./flash.ts";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { SheetRow } from "./sheet-row.tsx";
import { Text } from "./text.tsx";

export type HoldItem = {
  key: string;
  label: string;
  icon: IconName;
  /** 不能用的原因。 */
  why?: string;
  danger?: boolean;
  /** 按了不收起來（下載：手機要在手指按下去的那一刻接著存）。 */
  stay?: boolean;
  act: () => void;
};
const ROUND = 5;
export function HoldMenu({ title, subtitle, items, onClose }: { title: string; subtitle?: string; items: readonly HoldItem[]; onClose: () => void }) {
  return (
    <BottomSheet title={title} subtitle={subtitle} closeLabel={false} onClose={onClose}>
      <Items items={items} />
    </BottomSheet>
  );
}
function Items({ items }: { items: readonly HoldItem[] }) {
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  const [first, ...rest] = items;
  const [round, small] = [rest.slice(0, ROUND), rest.slice(ROUND)];
  const run = (x: HoldItem) => (x.why ? flashText(x.why) : x.stay ? x.act() : close(x.act));
  const ink = (x: HoldItem) => (x.why ? c.textMuted : x.danger ? c.danger : c.accentText);
  if (!first) return null;
  return (
    <View style={{ gap: sp(14) }}>
      <Button fullWidth icon={first.icon} label={first.label} onPress={() => run(first)} />
      <View style={{ flexDirection: "row" }}>
        {round.map((x) => (
          <Press key={x.key} label={x.label} aria-disabled={!!x.why} onPress={() => run(x)} style={{ flex: 1, minWidth: 0, alignItems: "center", gap: sp(5), opacity: x.why ? 0.5 : 1 }}>
            <View style={{ width: 50, height: 50, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: c.accentSoft }}>
              <Icon name={x.icon} size={24} color={ink(x)} fixed />
            </View>
            <Text center fixed lines={2} style={{ fontSize: 12.5, lineHeight: 16, color: x.why ? c.textMuted : c.text }}>
              {x.label}
            </Text>
          </Press>
        ))}
      </View>
      {small.length ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {small.map((x) => (
            <Press key={x.key} label={x.label} aria-disabled={!!x.why} onPress={() => run(x)} style={{ flexBasis: "30%", flexGrow: 1, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, paddingHorizontal: 6, opacity: x.why ? 0.5 : 1 }}>
              <Icon name={x.icon} size={18} color={ink(x)} fixed />
              <Text fixed lines={1} style={{ fontSize: 13.5, lineHeight: 20, color: x.why ? c.textMuted : x.danger ? c.danger : c.text }}>
                {x.label}
              </Text>
            </Press>
          ))}
        </View>
      ) : null}
    </View>
  );
}
/** 一顆最少這麼寬，字才放得下、手指才點得準。 */
const KEY_W = 54;
/** 長按選了好幾個以後，畫面最下面那一排可以做的事（雲端檔案、照片牆共用）。放不下的自動收進最右邊的「更多」（杜杜龍 2026-12-31）。 */
export function HoldBar({ items }: { items: readonly HoldItem[] }) {
  const [wide, setWide] = useState(0);
  const [open, setOpen] = useState(false);
  const room = wide ? Math.max(2, Math.floor(wide / KEY_W)) : items.length;
  const show = items.length > room ? items.slice(0, room - 1) : items;
  const rest = items.slice(show.length);
  return (
    <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ flexDirection: "row" }}>
      {show.map(({ key, ...x }) => (
        <HoldKey key={key} {...x} />
      ))}
      {rest.length ? <HoldKey icon="ellipsis-horizontal" label="更多" act={() => setOpen(true)} /> : null}
      {open ? (
        <BottomSheet title="更多" onClose={() => setOpen(false)}>
          <Rest items={rest} />
        </BottomSheet>
      ) : null}
    </View>
  );
}
function Rest({ items }: { items: readonly HoldItem[] }) {
  const close = useSheetDismiss();
  return items.map((x) => <SheetRow key={x.key} icon={x.icon} title={x.label} danger={x.danger} disabled={!!x.why} why={x.why} onPress={() => (x.stay ? x.act() : close(x.act))} />);
}
export function HoldKey({ icon, label, act, why, danger }: Omit<HoldItem, "key">) {
  const { c } = useTheme();
  const color = why ? c.textMuted : danger ? c.danger : c.accentText;
  return (
    <Press label={label} aria-disabled={!!why} onPress={() => (why ? flashText(why) : act())} style={{ flex: 1, minWidth: 0, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 2, opacity: why ? 0.5 : 1 }}>
      <Icon name={icon} size={23} color={color} fixed />
      <Text fixed lines={1} style={{ fontSize: 12, lineHeight: 16, color }}>
        {label}
      </Text>
    </Press>
  );
}
