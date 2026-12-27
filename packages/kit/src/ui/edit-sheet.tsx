/**
 * 編輯用的面板：取消在左、儲存在右，永遠貼在最下面（鍵盤打開就貼著鍵盤）。
 *   <EditSheet title="改名字" dirty={name !== old} onSave={save} onClose={close}>…欄位…</EditSheet>
 * onSave 存好會自動關；丟出錯誤或回 false 就留著，把原因顯示在按鈕上面。
 * 有修改沒存時，不管怎麼離開都會先問。
 */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { errorText } from "../data/errors.ts";
import { askUnsaved } from "../layers/unsaved.ts";
import { useTheme } from "../theme/theme.tsx";
import { BottomSheet, useSheetDismiss, type BottomSheetProps } from "./bottom-sheet.tsx";
import { Button } from "./button.tsx";
import { Text } from "./text.tsx";

export type EditSheetProps = Pick<BottomSheetProps, "title" | "subtitle" | "right" | "tall" | "scroll" | "bare"> & {
  onClose: () => void;
  onSave: () => Promise<boolean | void> | boolean | void;
  /** 有沒有修改過。沒有修改時左邊叫「關閉」、右邊不能按。 */
  dirty: boolean;
  /** 還不能存的原因（少填了什麼），顯示在按鈕上面。 */
  why?: string;
  /** 還在算、還沒選好：先不能按，寫灰字，不是錯誤。 */
  wait?: string;
  /** 預設：管理中心「發布」、其他「儲存」。 */
  saveLabel?: string;
  /** 新增的面板：沒改過也可以按。 */
  always?: boolean;
  children: ReactNode;
};
export function EditSheet({ onClose, onSave, dirty, why, wait, saveLabel, always, children, ...rest }: EditSheetProps) {
  const { look } = useTheme();
  const label = saveLabel ?? (look.key === "admin" ? "發布" : "儲存");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const save = useCallback(async (): Promise<boolean> => {
    if (wait) return false;
    if (why) {
      setError(why);
      return false;
    }
    setSaving(true);
    setError(null);
    try {
      return (await onSave()) !== false;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      setSaving(false);
    }
  }, [onSave, why, wait]);
  const ask = useCallback(() => askUnsaved({ save, saveLabel: label }), [save, label]);
  const [done, setDone] = useState(false);
  return (
    <BottomSheet {...rest} onClose={onClose} closeLabel={false} beforeClose={dirty && !done ? ask : undefined} footer={<Actions dirty={dirty} can={(dirty || !!always) && !why && !wait} label={label} saving={saving} wait={wait} error={(wait ? null : error) ?? why ?? null} save={save} onDone={() => setDone(true)} done={done} />}>
      {children}
    </BottomSheet>
  );
}

function Actions({ dirty, can, label, saving, wait, error, save, onDone, done }: { dirty: boolean; can: boolean; label: string; saving: boolean; wait?: string; error: string | null; save: () => Promise<boolean>; onDone: () => void; done: boolean }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  // 存好了：等「離開前要問」解除之後再滑下去，才不會又跳出「還沒存」。
  useEffect(() => {
    if (done) close();
  }, [done, close]);
  return (
    <View style={{ gap: sp(8) }}>
      {error ? (
        <Text variant="callout" tone="danger" role="alert">
          {error}
        </Text>
      ) : wait ? (
        <Text variant="callout" tone="muted">
          {wait}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button label={dirty ? "取消" : "關閉"} variant={dirty ? "cancel" : "secondary"} onPress={() => close()} fullWidth disabled={saving} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button
            label={label}
            loading={saving}
            disabled={!can}
            fullWidth
            onPress={() =>
              void save().then((ok) => {
                if (ok) onDone();
              })
            }
          />
        </View>
      </View>
    </View>
  );
}
