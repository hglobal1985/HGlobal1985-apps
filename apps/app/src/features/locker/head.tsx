/** 整櫃最上面固定的兩排：排序＋四顆小圓鈕（搜尋時原地換成搜尋框）、分類。 */
import { memo } from "react";
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Chips, Field, Icon, type IconName, Press, SegmentTabs, Text } from "@kit/ui";
import { flipSort, type Sort, SORTS, type Tab, TABS } from "./core.ts";

export type Find = { text: string; scope: "mine" | "all" };
type Props = {
  sort: Sort;
  onSort: (s: Sort) => void;
  tab: Tab;
  onTab: (t: Tab) => void;
  /** 正在搜尋：打的字和範圍；沒在搜尋是 null。 */
  find: Find | null;
  onFind: (f: Find | null) => void;
  /** 範圍「這一櫃」怎麼說。 */
  here: string;
  /** 可以逛全站的人才有「全站」。 */
  everywhere: boolean;
  /** 不能放東西進來的原因；可以就不給。 */
  whyAdd?: string;
  onAdd: () => void;
  onSettings: () => void;
  onReload: () => void;
};
export const BoardHead = memo(function BoardHead({ sort, onSort, tab, onTab, find, onFind, here, everywhere, whyAdd, onAdd, onSettings, onReload }: Props) {
  const { sp } = useTheme();
  const { width } = useLayout();
  // 手機寬度照比例變大變小，一定排得進同一列。
  const round = Math.round(Math.max(32, Math.min(40, width * 0.092)));
  return (
    <View style={{ gap: sp(8), paddingBottom: sp(8) }}>
      {find ? (
        <View style={{ gap: sp(8) }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
            <View style={{ flex: 1 }}>
              <Field kind="search" icon="search" autoFocus clearable placeholder="檔名、文字、日期（12/11）" value={find.text} onChange={(text) => onFind({ ...find, text })} />
            </View>
            <Button variant="ghost" size="small" label="取消" onPress={() => onFind(null)} />
          </View>
          {find.text.trim() && everywhere ? <Chips options={[{ key: "mine", label: here }, { key: "all", label: "全站" }]} value={find.scope} onChange={(scope) => onFind({ ...find, scope: scope as Find["scope"] })} /> : null}
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View style={{ flex: 1, minWidth: 0, flexDirection: "row" }}>
            {SORTS.map((s) => (
              <SortButton key={s.key} s={s} now={sort} wide={width >= 700} onPress={() => onSort(flipSort(sort, s.key))} />
            ))}
          </View>
          <Round size={round} icon="search" label="搜尋" onPress={() => onFind({ text: "", scope: "mine" })} />
          <Round size={round} icon="refresh" label="重新整理" onPress={onReload} />
          <Round size={round} icon="settings-outline" label="設定" onPress={onSettings} />
          {/* 可以放的人，＋ 在上面的工具列；不能放的照樣看得到，灰色。 */}
          {whyAdd ? <Round size={round} icon="add" label="放檔案進來" onPress={onAdd} why={whyAdd} solid /> : null}
        </View>
      )}
      <SegmentTabs options={TABS.map((t) => ({ key: t.key, label: t.label }))} value={tab} onChange={(k) => onTab(k as Tab)} perRow={6} />
    </View>
  );
});

function SortButton({ s, now, wide, onPress }: { s: (typeof SORTS)[number]; now: Sort; wide: boolean; onPress: () => void }) {
  const { c } = useTheme();
  const { width } = useLayout();
  const on = now.by === s.key;
  const down = on ? now.desc : s.key !== "name";
  const size = Math.round(Math.max(12, Math.min(16, width * 0.034)));
  return (
    <Press squeeze="row" label={`照${s.label}排，${down ? s.down : s.up}`} aria-selected={on} onPress={onPress} style={{ flex: wide ? undefined : 1, minWidth: 0, minHeight: 44, paddingHorizontal: wide ? 12 : 2, flexDirection: wide ? "row" : "column", gap: wide ? 6 : 0, alignItems: "center", justifyContent: "center", opacity: on ? 1 : 0.55 }}>
      <Text fixed bold={on} lines={1} style={{ fontSize: size, lineHeight: size * 1.35, color: on ? c.accentText : c.text }}>
        {s.label}
      </Text>
      <Text fixed lines={1} style={{ fontSize: size - 1.5, lineHeight: size * 1.3, color: on ? c.accentText : c.textMuted }}>
        {`${down ? "⌄" : "⌃"}${down ? s.down : s.up}`}
      </Text>
    </Press>
  );
}
function Round({ size, icon, label, onPress, why, solid }: { size: number; icon: IconName; label: string; onPress: () => void; why?: string; solid?: boolean }) {
  const { c } = useTheme();
  const off = !!why;
  return (
    <Press label={why ? `${label}（${why}）` : label} aria-disabled={off} onPress={onPress} hitSlop={6} style={{ width: size, height: size, borderRadius: 99, alignItems: "center", justifyContent: "center", backgroundColor: solid && !off ? c.accent : c.accentSoft, opacity: off ? 0.45 : 1 }}>
      <Icon name={icon} size={size * 0.56} color={solid && !off ? c.textOnAccent : c.accentText} fixed />
    </Press>
  );
}
