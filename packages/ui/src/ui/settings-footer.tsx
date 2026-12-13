import { StyleSheet, View } from "react-native";
import { usePermReadOnly } from "@/lib/perm-point";
import { useKeyboardOwner } from "@/lib/keyboard";
import { space } from "@/theme/tokens";
import { Button } from "./button";
import { NoticeBox } from "./notice-box";

/**
 * 設定頁統一的存檔列（杜杜龍 2026-11-26 永久指示：設定下所有頁面，一頁只有一個存檔鈕、固定在同一個位置，不分區塊各自存檔）。
 * 一律放在 `Screen` 的 `footer`：左邊「還原」（紅框取消樣式）、右邊「儲存」（深綠）；沒有修改時兩顆都灰掉但位置不變。
 * 搭配 `useUnsavedPrompt`（lib/settings-page.tsx）：有未存的修改要離開頁面時，會主動問「儲存／放棄修改／繼續編輯」。
 */
export function SettingsFooter({ dirty, saving = false, onSave, onDiscard }: { dirty: boolean; saving?: boolean; onSave: () => void; onDiscard: () => void }) {
  // 功能權限模組（lib/perm-point.tsx）：這個人在這一頁只能看 → 不放儲存鈕，改成一行說明（伺服器也會擋下寫入）。
  const readOnly = usePermReadOnly();
  // 鍵盤收起（杜杜龍 2026-12-13 第5款＋第3款）：打字時這一列被鍵盤擋住，所以交給全站的 KeyboardBarHost 在鍵盤正上方畫「還原｜⌄ 收鍵盤｜儲存」。
  useKeyboardOwner(readOnly ? null : { inline: false, actions: { cancel: { label: "還原", onPress: onDiscard, disabled: !dirty || saving }, save: { label: "儲存", onPress: onSave, disabled: !dirty || saving, loading: saving } } });
  if (readOnly) return <NoticeBox text="你只有查看這一頁的權限，不能儲存修改。" />;
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Button variant="cancel" label="還原" icon="refresh-outline" onPress={onDiscard} disabled={!dirty || saving} fullWidth />
      </View>
      <View style={{ flex: 1 }}>
        <Button label="儲存" icon="save-outline" onPress={onSave} loading={saving} disabled={!dirty || saving} fullWidth />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({ row: { flexDirection: "row", gap: space.sm } });
