import { Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useBackToClose } from "@/lib/back-close";
import { shownOffNotes } from "@/lib/select-set";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { flashText } from "./flash-notice";
import { Icon, type IconName } from "./icon";
import { ShareIcon } from "./share-icon";
import { AppText } from "./text";

/**
 * 「長按多選編輯工具列」【全站共用模組】（杜杜龍 2026-12-20：這個元件未來還會套用在很多其他地方，新增任何長按多選一律用它，不可另做）。
 * 原本是 LINE 雲頻道的操作列（杜杜龍 2026-12-18「長按縮圖就可以編輯」），2026-12-20 搬到共用元件；元件本身不認識儲存櫃。
 *
 * 畫面：第一列＝✕ 離開、「已選 N 個」、全選；第二列＝一排操作按鈕，強制同一列（7 顆以內平分寬度；8 顆以上改成可以左右滑）。
 * 不能用的操作保持顯示、變灰，點了用小提示說明原因（`off`）；`showOff` 的按鈕另外把原因用小字直接寫在工具列下方。
 * 選取狀態（長按進入、點格子勾選、✕ 離開、全選）用 `lib/select-mode.ts` 的 `useSelectMode`。
 * 瀏覽器／手機的「上一頁」＝離開多選（`useBackToClose`，這裡內建，不用各頁自己攔）。
 * 已套用：LINE 雲頻道（`features/locker/locker-body.tsx`）、課程檔案下載（`features/files/files-screen.tsx`）、中心頁 EDM（`features/courses/album.tsx`）。
 */
export type SelectAction = {
  /** 代碼（同一排不可重複）。 */
  key: string;
  /** 按鈕下方的名稱（兩到四個字）。 */
  label: string;
  /** 圖示名稱；"share"＝全站同一個分享圖示（蘋果與安卓長得不一樣）。 */
  icon: IconName | "share";
  /** 有值＝灰色不能按，點了跳出這句原因。 */
  off?: string;
  /** 灰色時，把原因用小字直接寫在工具列下方（不用點就看得到）。 */
  showOff?: boolean;
  /** 危險色（紅色，例如刪除）。 */
  danger?: boolean;
  onPress: () => void;
};

/** 這一列的字不跟系統字體放大（和上方排序列一樣），才不會擠到換行或「…」。 */
const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};
/** 一排最多平分幾顆；超過就改成可以左右滑（每顆固定寬度）。 */
const FIT_MAX = 7;

export function SelectToolbar({ count, allOn, canAll, busy = false, acts, onAll, onCancel, noun = "檔案", unit = "個" }: { /** 勾了幾個。 */ count: number; /** 目前列出來的是不是全勾了（全選鈕變成「取消全選」）。 */ allOn: boolean; /** 有沒有東西可以全選。 */ canAll: boolean; /** 正在送出（整排暫時不能按）。 */ busy?: boolean; acts: SelectAction[]; onAll: () => void; onCancel: () => void; /** 選的是什麼（提示文字用，預設「檔案」；中心 EDM 給「EDM」）。 */ noun?: string; /** 量詞（預設「個」；照片、EDM 給「張」）。 */ unit?: string }) {
  const { c } = useTheme();
  // 瀏覽器／手機的「上一頁」＝離開多選（工具列只在多選中才會出現）。
  useBackToClose(onCancel);
  const notes = busy ? [] : shownOffNotes(count, acts);
  const wide = acts.length > FIT_MAX;
  const buttons = acts.map((a) => {
    // 一個都沒勾：每顆都灰色，點了提醒先選。
    const off = busy ? "處理中，請稍候" : !count ? `請先點一下要處理的${noun}` : a.off;
    const ink = a.danger ? c.danger : c.accentText;
    return (
      <Pressable key={a.key} accessibilityRole="button" accessibilityLabel={off ? `${a.label}（${off}）` : `${a.label}，已選 ${count} ${unit}`} accessibilityState={{ disabled: !!off }} onPress={() => (off ? flashText(off) : a.onPress())} style={({ pressed }) => [wide ? styles.actWide : styles.act, { opacity: off ? 0.35 : pressed ? 0.6 : 1 }]}>
        {a.icon === "share" ? <ShareIcon size={22} color={ink} /> : <Icon name={a.icon} size={22} color={ink} />}
        <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 12, lineHeight: 15, fontWeight: "600", color: ink }}>
          {a.label}
        </AppText>
      </Pressable>
    );
  });
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="離開多選" hitSlop={6} onPress={onCancel} style={[styles.round, { backgroundColor: c.accentSoft }]}>
          <Icon name="close" size={22} color={c.accentText} />
        </Pressable>
        <AppText variant="headline" numberOfLines={1} style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
          {count ? `已選 ${count} ${unit}` : `點一下選取${noun}`}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={allOn ? "取消全選" : `全選目前列出來的${noun}`} accessibilityState={{ disabled: !canAll }} disabled={!canAll} hitSlop={6} onPress={onAll} style={[styles.pill, { backgroundColor: allOn ? c.accent : c.accentSoft, opacity: canAll ? 1 : 0.35 }]}>
          <Icon name="checkmark-done-outline" size={18} color={allOn ? c.textOnAccent : c.accentText} />
          <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 14, lineHeight: 18, fontWeight: "700", color: allOn ? c.textOnAccent : c.accentText }}>
            {allOn ? "取消全選" : "全選"}
          </AppText>
        </Pressable>
      </View>
      {wide ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.actsWide, { backgroundColor: c.accentSoft }]} contentContainerStyle={{ paddingVertical: 4 }}>
          {buttons}
        </ScrollView>
      ) : (
        <View style={[styles.acts, { backgroundColor: c.accentSoft }]}>{buttons}</View>
      )}
      {notes.map((t) => (
        <View key={t} style={styles.note} accessibilityRole="text">
          <Icon name="information-circle-outline" size={16} color={c.textMuted} />
          <AppText variant="caption" tone="muted" style={{ flex: 1, minWidth: 0 }}>
            {t}
          </AppText>
        </View>
      ))}
    </View>
  );
}

/**
 * 剪下之後的「貼上」列（和多選工具列同一套樣式）：顯示剪了幾個、「貼到這裡」「取消」。走到要放的地方再按貼到這裡。
 * `off`＝不能貼的原因（例如本來就在這裡）：貼到這裡變灰，點了說明原因。
 */
export function SelectPasteBar({ count, off: why, busy = false, onPaste, onCancel, noun = "檔案", unit = "個" }: { count: number; /** 不能貼的原因；可以貼就不給。 */ off?: string; busy?: boolean; onPaste: () => void; onCancel: () => void; noun?: string; unit?: string }) {
  const { c } = useTheme();
  const off = busy ? "處理中，請稍候" : (why ?? "");
  return (
    <View style={[styles.paste, { backgroundColor: c.accentSoft }]}>
      <Icon name="cut-outline" size={20} color={c.accentText} />
      <AppText variant="callout" numberOfLines={1} style={{ flex: 1, minWidth: 0, color: c.accentText, fontWeight: "700" }}>
        已剪下 {count} {unit}
      </AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={off ? `貼到這裡（${off}）` : `把剪下的 ${count} ${unit}${noun}貼到這裡`} accessibilityState={{ disabled: !!off }} hitSlop={4} onPress={() => (off ? flashText(off) : onPaste())} style={[styles.pill, { backgroundColor: c.accent, opacity: off ? 0.35 : 1 }]}>
        <Icon name="clipboard-outline" size={18} color={c.textOnAccent} />
        <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 14, lineHeight: 18, fontWeight: "700", color: c.textOnAccent }}>
          貼到這裡
        </AppText>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel="取消剪下" hitSlop={6} onPress={onCancel} style={[styles.pill, { backgroundColor: c.background }]}>
        <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 14, lineHeight: 18, fontWeight: "700", color: c.accentText }}>
          取消
        </AppText>
      </Pressable>
    </View>
  );
}

export const SELECT_PICK_COLOR = "#2e7d32";
/** 格子上的勾選圈（多選中每格一個；勾了變綠色打勾）。放在格子裡（絕對定位）。 */
export function SelectMark({ on, size = 22, corner = "bottom" }: { on: boolean; size?: number; /** 放右下角（預設）或右上角。 */ corner?: "bottom" | "top" }) {
  return (
    <View style={[styles.mark, { width: size, height: size, borderRadius: size / 2, right: Math.round(size / 5), [corner]: Math.round(size / 5) }, on && { backgroundColor: SELECT_PICK_COLOR, borderColor: SELECT_PICK_COLOR }]} pointerEvents="none">
      {on ? <Icon name="checkmark" size={Math.round(size * 0.7)} color="#fff" /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  pill: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, borderRadius: 18 },
  // 操作強制同一列：每顆平分寬度，圖示在上、兩個字的名稱在下。
  acts: { flexDirection: "row", alignItems: "stretch", borderRadius: radius.md, paddingVertical: 4 },
  act: { flex: 1, minWidth: 0, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  // 8 顆以上：每顆固定寬度、可以左右滑。
  actsWide: { borderRadius: radius.md, flexGrow: 0 },
  actWide: { width: 64, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  note: { flexDirection: "row", alignItems: "flex-start", gap: 4, paddingHorizontal: 4 },
  paste: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 10 },
  mark: { position: "absolute", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" },
});
