import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { BottomSheet } from "@/ui/bottom-sheet";

/**
 * 「單元」模式的篩選：三個勾選（由左到右：主題、總結、短影音），強制排成同一排、不換行（杜杜龍 2026-11-16 定案，取代原本的三顆眼睛按鈕）。
 * - 主題（原主講人）：只顯示標了主題的章節與教材。
 * - 總結：只顯示「總結與銷售課程」章節。可與主講人同時勾選（兩者都勾＝兩種章節都顯示）。
 * - 短影音：只顯示短影音，其餘不顯示；不能和另外兩個同時存在（勾短影音會取消另外兩個，勾另外兩個會取消短影音）。
 * 都沒勾＝全部顯示。值（存在手機本機）用「+」連接：speaker、summary、shorts；都沒有＝all。舊版的值讀得懂（舊的「不看…」忽略）。
 */
export type UnitFilterValue = string;
type Unit = { speaker: boolean; summary: boolean; shorts: boolean };

const parse = (v: string | null | undefined): Unit => {
  const set = new Set((v ?? "").split(/[+_]/));
  const u = { speaker: set.has("speaker"), summary: set.has("summary"), shorts: set.has("shorts") };
  return u.shorts ? { speaker: false, summary: false, shorts: true } : u; // 短影音不能與其他並存
};
const compose = (u: Unit): UnitFilterValue => {
  const parts = [u.speaker ? "speaker" : "", u.summary ? "summary" : "", u.shorts ? "shorts" : ""].filter(Boolean);
  return parts.length ? parts.join("+") : "all";
};

/** 單元清單套用篩選：勾了主講人／總結＝符合其中任何一種就顯示；勾了短影音＝只顯示短影音。 */
export const unitFilterPass = (f: UnitFilterValue, l: { isSpeaker?: boolean; isShorts?: boolean; isSummary?: boolean }) => {
  const u = parse(f);
  if (u.shorts) return !!l.isShorts;
  if (u.speaker || u.summary) return (u.speaker && !!l.isSpeaker) || (u.summary && !!l.isSummary);
  return true;
};

/** 讀取已存的選擇（不認得的值視為全部）。 */
export const parseUnitFilter = (v: string | null | undefined): UnitFilterValue => compose(parse(v));

export function UnitFilter({ value, onChange, counts }: { value: UnitFilterValue; onChange: (v: UnitFilterValue) => void; /** 第二行小字的教材總數（杜杜龍 2026-12-07）；沒給就不顯示。 */ counts?: { speaker: number; summary: number; shorts: number } }) {
  const u = parse(value);
  return (
    <View style={styles.row}>
      <CheckItem label="主題" count={counts?.speaker} checked={u.speaker} onPress={() => onChange(compose({ speaker: !u.speaker, summary: u.summary, shorts: false }))} />
      <CheckItem label="總結" count={counts?.summary} checked={u.summary} onPress={() => onChange(compose({ speaker: u.speaker, summary: !u.summary, shorts: false }))} />
      <CheckItem label="短影音" count={counts?.shorts} checked={u.shorts} onPress={() => onChange(compose(u.shorts ? { speaker: false, summary: false, shorts: false } : { speaker: false, summary: false, shorts: true }))} />
    </View>
  );
}

/**
 * 手機直式的篩選鈕（杜杜龍 2026-12-06）：只佔一顆按鈕的寬度（漏斗圖示），點開上拉面板勾選主題／總結／短影音；有勾選時鈕變綠色。
 * 寬版（平板、手機橫放）仍用上面三個並排的勾選。
 */
export function UnitFilterButton({ value, onChange }: { value: UnitFilterValue; onChange: (v: UnitFilterValue) => void }) {
  const { c } = useTheme();
  const [open, setOpen] = useState(false);
  const u = parse(value);
  const on = u.speaker || u.summary || u.shorts;
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={on ? "篩選（已套用）" : "篩選"}
        onPress={() => setOpen(true)}
        style={{ width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md, backgroundColor: on ? c.accentSoft : c.surface, borderColor: on ? c.accent : c.border }}
      >
        <Icon name="funnel-outline" size={22} color={on ? c.accent : c.text} />
      </Pressable>
      {open ? (
        <BottomSheet onClose={() => setOpen(false)}>
          <AppText variant="headline">篩選</AppText>
          <UnitFilter value={value} onChange={onChange} />
        </BottomSheet>
      ) : null}
    </>
  );
}

function CheckItem({ label, checked, onPress, count }: { label: string; checked: boolean; onPress: () => void; count?: number }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityState={{ checked }}
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.item, { backgroundColor: checked ? c.accentSoft : c.surface, borderColor: checked ? c.accent : c.border }]}
    >
      {/* 眼睛（杜杜龍 2026-12-07）：開＝睜眼（綠）；關＝眼睛加一條斜線、灰色。 */}
      <Icon name={checked ? "eye-outline" : "eye-off-outline"} size={24} color={checked ? c.accent : c.textMuted} />
      <View style={{ alignItems: "center", flexShrink: 0 }}>
        <AppText variant="callout" style={{ color: checked ? c.accentText : c.textMuted, fontWeight: "700" }}>
          {label}
        </AppText>
        {count !== undefined ? (
          <AppText variant="caption" style={{ color: checked ? c.accentText : c.textMuted, fontSize: 11, lineHeight: 13 }}>
            {count} 個教材
          </AppText>
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 強制同一排、不換行；文字與勾選框貼近邊框（內距 4、間距 4），文字一律完整顯示、不縮小字體、不用「…」。
  // 各項先依內容寬度，剩下的空間平均分配（flexBasis auto + flexGrow）。
  row: { flexDirection: "row", flexWrap: "nowrap", gap: 6, paddingTop: space.xs },
  item: { flexGrow: 1, flexShrink: 1, flexBasis: "auto", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, minHeight: minTouch, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 4 },
});
