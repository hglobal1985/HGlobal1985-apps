import { useSyncExternalStore } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { AppText, Icon, ShareIcon, type IconName } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { getLockerClip, onLockerClip, type LockerClip } from "./locker-select";

/**
 * 儲存櫃「長按進入多選編輯」的操作列（杜杜龍 2026-12-18「長按縮圖就可以編輯」）。
 * 多選時取代上方那一列（排序、搜尋、重新整理、設定、＋），一樣釘在頂端：
 * 第一列＝✕ 離開、「已選 N 個」、全選；第二列＝一排操作（誰看得到、搬移、剪下、分享、改名、刪除），強制同一列。
 * 不能用的操作保持顯示、變灰，點了用小提示說明原因（`off`）。要新增操作：在 `locker-body.tsx` 的 `acts` 加一筆。
 */
export type SelectAct = { key: string; label: string; /** "share"＝全站同一個分享圖示（蘋果與安卓長得不一樣）。 */ icon: IconName | "share"; /** 有值＝灰色，點了跳出這句原因。 */ off?: string; danger?: boolean; onPress: () => void };

/**
 * 多選操作的共用按鈕（杜杜龍 2026-12-19「課程檔案下載＆LINE雲頻道，雙方要使用同一套的模組元件」）：
 * 誰看得到、搬移、分享、改名、刪除——兩邊一律用這一份（名稱、圖示、順序、灰色原因都一樣），各自只多一顆自己的（課程檔案下載＝品牌、雲頻道＝剪下），一排固定 6 顆。
 * extra＝自己那一顆；at＝插在第幾顆（0＝最前面）。
 */
export const SELECT_RENAME_ONE = "一次只能改一個檔案的名稱";
export function selectActs(o: { count: number; shareMax: number; levelOff?: string; extra?: SelectAct; at?: number; onLevel: () => void; onMove: () => void; onShare: () => void; onRename: () => void; onDelete: () => void }): SelectAct[] {
  const list: SelectAct[] = [
    { key: "level", label: "誰看得到", icon: "eye-outline", off: o.levelOff, onPress: o.onLevel },
    { key: "move", label: "搬移", icon: "folder-open-outline", onPress: o.onMove },
    { key: "share", label: "分享", icon: "share", off: o.count > o.shareMax ? `一次最多分享 ${o.shareMax} 個` : undefined, onPress: o.onShare },
    { key: "rename", label: "改名", icon: "create-outline", off: o.count > 1 ? SELECT_RENAME_ONE : undefined, onPress: o.onRename },
    { key: "delete", label: "刪除", icon: "trash-outline", danger: true, onPress: o.onDelete },
  ];
  if (o.extra) list.splice(Math.max(0, Math.min(list.length, o.at ?? 0)), 0, o.extra);
  return list;
}

/** 這一列的字不跟系統字體放大（和上方排序列一樣），才不會擠到換行或「…」。 */
const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};

export function SelectBar({ count, allOn, canAll, busy, acts, onAll, onCancel }: { /** 勾了幾個。 */ count: number; /** 目前列出來的是不是全勾了（全選鈕變成「取消全選」）。 */ allOn: boolean; /** 有沒有東西可以全選。 */ canAll: boolean; /** 正在送出（整排暫時不能按）。 */ busy: boolean; acts: SelectAct[]; onAll: () => void; onCancel: () => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <View style={styles.top}>
        <Pressable accessibilityRole="button" accessibilityLabel="離開多選" hitSlop={6} onPress={onCancel} style={[styles.round, { backgroundColor: c.accentSoft }]}>
          <Icon name="close" size={22} color={c.accentText} />
        </Pressable>
        <AppText variant="headline" numberOfLines={1} style={{ flex: 1, minWidth: 0 }} accessibilityLiveRegion="polite">
          {count ? `已選 ${count} 個` : "點一下選取檔案"}
        </AppText>
        <Pressable accessibilityRole="button" accessibilityLabel={allOn ? "取消全選" : "全選目前列出來的檔案"} accessibilityState={{ disabled: !canAll }} disabled={!canAll} hitSlop={6} onPress={onAll} style={[styles.pill, { backgroundColor: allOn ? c.accent : c.accentSoft, opacity: canAll ? 1 : 0.35 }]}>
          <Icon name="checkmark-done-outline" size={18} color={allOn ? c.textOnAccent : c.accentText} />
          <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 14, lineHeight: 18, fontWeight: "700", color: allOn ? c.textOnAccent : c.accentText }}>
            {allOn ? "取消全選" : "全選"}
          </AppText>
        </Pressable>
      </View>
      <View style={[styles.acts, { backgroundColor: c.accentSoft }]}>
        {acts.map((a) => {
          // 一個都沒勾：每顆都灰色，點了提醒先選檔案。
          const off = busy ? "處理中，請稍候" : !count ? "請先點一下要處理的檔案" : a.off;
          const ink = a.danger ? c.danger : c.accentText;
          return (
            <Pressable key={a.key} accessibilityRole="button" accessibilityLabel={off ? `${a.label}（${off}）` : `${a.label}，已選 ${count} 個`} accessibilityState={{ disabled: !!off }} onPress={() => (off ? flashText(off) : a.onPress())} style={({ pressed }) => [styles.act, { opacity: off ? 0.35 : pressed ? 0.6 : 1 }]}>
              {a.icon === "share" ? <ShareIcon size={22} color={ink} /> : <Icon name={a.icon} size={22} color={ink} />}
              <AppText numberOfLines={1} {...NO_SCALE} style={{ fontSize: 12, lineHeight: 15, fontWeight: "600", color: ink }}>
                {a.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** 目前剪下的檔案（換頁、換資料夾都還在；畫面跟著更新）。 */
export const useLockerClip = (): LockerClip | null => useSyncExternalStore(onLockerClip, getLockerClip, getLockerClip);

/**
 * 剪下之後的「貼上」列：顯示剪了幾個、「貼到這裡」「取消」。走到要放的資料夾再按貼到這裡。
 * `sameHere`＝剪下的檔案本來就全部在這個資料夾：貼到這裡變灰，點了說明原因。
 */
export function PasteBar({ count, sameHere, busy, onPaste, onCancel }: { count: number; sameHere: boolean; busy: boolean; onPaste: () => void; onCancel: () => void }) {
  const { c } = useTheme();
  const off = busy ? "處理中，請稍候" : sameHere ? "這些檔案本來就在這個資料夾；請先進到要放的資料夾" : "";
  return (
    <View style={[styles.paste, { backgroundColor: c.accentSoft }]}>
      <Icon name="cut-outline" size={20} color={c.accentText} />
      <AppText variant="callout" numberOfLines={1} style={{ flex: 1, minWidth: 0, color: c.accentText, fontWeight: "700" }}>
        已剪下 {count} 個
      </AppText>
      <Pressable accessibilityRole="button" accessibilityLabel={off ? `貼到這裡（${off}）` : `把剪下的 ${count} 個檔案貼到這裡`} accessibilityState={{ disabled: !!off }} hitSlop={4} onPress={() => (off ? flashText(off) : onPaste())} style={[styles.pill, { backgroundColor: c.accent, opacity: off ? 0.35 : 1 }]}>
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

const styles = StyleSheet.create({
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  round: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  pill: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 12, borderRadius: 18 },
  // 操作強制同一列：每顆平分寬度，圖示在上、兩個字的名稱在下。
  acts: { flexDirection: "row", alignItems: "stretch", borderRadius: radius.md, paddingVertical: 4 },
  act: { flex: 1, minWidth: 0, minHeight: 48, alignItems: "center", justifyContent: "center", gap: 2 },
  paste: { flexDirection: "row", alignItems: "center", gap: 8, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 10 },
});
