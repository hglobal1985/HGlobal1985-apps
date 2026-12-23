import { createContext, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { confirmSheet } from "@/features/confirm";
import { space } from "@/theme/tokens";
import { AppText, BlockOrderProvider, ReorderButton, ReorderHostCtx, Button, NoticeBox, SettingsBlocks } from "@/ui";
import { useBlockOrder } from "@/lib/block-order";
import { BottomSheet, useVisibleArea } from "@/ui/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { KeyboardDismissButton } from "@/ui/keyboard-bar";
import { useKeyboardOwner, type KeyboardActions } from "@/lib/keyboard";
/** 編輯面板標題列最左邊的小圖示按鈕（杜杜龍 2026-12-21：教材的複製、移到其他區塊、刪除，原本第一階段選單合併進來）。 */
export const EditSheetHeadCtx = createContext<ReactNode>(null);
import { useModeProfile } from "@/lib/app-mode";

/**
 * 面板裡的內容（封面上傳、名稱、地址…）自己有「儲存」時，登記到面板下方那一列（杜杜龍 2026-11-17：儲存與關閉永遠同一列）。
 * 杜杜龍 2026-12-11：面板裡各區塊**禁止**自己放儲存鈕；同一個面板可以有很多個區塊登記，下方只有一顆共用的「儲存」，
 * 按下去會把所有「有修改」的區塊依序儲存（鈕上一律只寫「儲存」）。
 * onPress 可以回傳 Promise（會等它做完再存下一個）。dirty＝false 表示沒修改（不會被執行；全部都沒修改時鈕是灰的）。
 */
export type SheetSave = { label: string; onPress: () => void | Promise<unknown>; busy?: boolean; disabled?: boolean; dirty?: boolean };
const SaveSlot = createContext<((id: string, s: SheetSave | null) => void) | null>(null);
/** 在 EditSheet 裡面登記儲存鈕（傳 null＝沒有）；回傳 true＝真的在面板裡（呼叫端就不要再自己畫儲存鈕）。 */
export function useSheetSave(spec: SheetSave | null): boolean {
  const set = useContext(SaveSlot);
  const id = useId();
  const press = useRef(spec?.onPress);
  press.current = spec?.onPress;
  const on = !!spec;
  useEffect(() => {
    if (!set) return;
    set(id, on ? { label: spec!.label, busy: spec!.busy, disabled: spec!.disabled, dirty: spec!.dirty, onPress: () => press.current?.() } : null);
    return () => set(id, null);
  }, [set, id, on, spec?.label, spec?.busy, spec?.disabled, spec?.dirty]); // eslint-disable-line react-hooks/exhaustive-deps
  return !!set;
}

/**
 * 課程頁「原地編輯」用的底部面板：上方標題、中間可捲動的欄位、下方固定兩顆按鈕（左「取消」、右「儲存」）。
 * 改到一半要關掉：先從下方彈出確認「還沒儲存，要放棄修改嗎？」（左「繼續編輯」、右「放棄」）。
 * 鍵盤彈出時內容會往上推，輸入框不會被鍵盤遮住。
 */
export function EditSheet({
  title,
  onClose,
  onSave,
  dirty,
  busy = false,
  error,
  saveLabel = "儲存",
  hideSave = false,
  headRight,
  onEdit,
  children,
}: {
  title: string;
  onClose: () => void;
  onSave?: () => void;
  /** 有沒有還沒儲存的修改；沒傳＝不追蹤（取消鈕一律叫「取消」）。 */
  dirty?: boolean;
  busy?: boolean;
  error?: string | null;
  saveLabel?: string;
  /** 只有「關閉」（例如章節面板裡各自有儲存鈕、或只是查看）。 */
  hideSave?: boolean;
  /** 標題列右邊自訂內容（例如「素材／課程」切換）；有的話取代「素材」標示。 */
  headRight?: ReactNode;
  /** 鎖住狀態（杜杜龍 2026-12-12，比照至尊模式）：有傳＝右邊的「儲存」換成紅色填滿的「編輯」，按了由呼叫端解鎖。 */
  onEdit?: () => void;
  children: ReactNode;
}) {
  const { height } = useWindowDimensions();
  // 「取消／儲存」永遠看得到（杜杜龍 2026-12-23）：iPhone 打字時可視範圍只剩一半，紅字提醒一出現就把按鈕擠出畫面。
  // 捲動區的高度＝看得到的高度扣掉標題、紅字、按鈕列（實際量的），剩多少給多少；外框和 BottomSheet 的最高高度同一套算法。
  const seen = useVisibleArea()?.height ?? height;
  const insets = useSafeAreaInsets();
  const [chrome, setChrome] = useState({ top: 0, err: 0, btn: 60 });
  const measure = (k: "top" | "err" | "btn") => (e: { nativeEvent: { layout: { height: number } } }) => {
    const h = Math.ceil(e.nativeEvent.layout.height);
    setChrome((o) => (o[k] === h ? o : { ...o, [k]: h }));
  };
  const blockOrder = useBlockOrder();
  const [slots, setSlots] = useState<Record<string, SheetSave>>({});
  const setSlot = useCallback((id: string, s: SheetSave | null) => setSlots((m) => {
    if (!s) {
      if (!(id in m)) return m;
      const { [id]: _drop, ...rest } = m;
      return rest;
    }
    return { ...m, [id]: s };
  }), []);
  const list = Object.values(slots);
  const hasSlot = list.length > 0;
  const runnable = list.filter((x) => !x.disabled && x.dirty !== false);
  const [running, setRunning] = useState(false);
  const saveAll = async () => {
    setRunning(true);
    try {
      for (const x of runnable) await x.onPress();
    } finally {
      setRunning(false);
    }
  };
  // 超級管理員「調整順序」鈕，和標題同一列；面板裡任何一組區塊可排序就出現（共用同一個開關）
  const [reorder, setReorder] = useState(false);
  const [cans, setCans] = useState<Record<string, boolean>>({});
  const setCan = useCallback((id: string, can: boolean) => setCans((m) => (!!m[id] === can ? m : { ...m, [id]: can })), []);
  const reorderHost = useMemo(() => ({ reorder, setCan }), [reorder, setCan]);
  const reorderBtn = Object.values(cans).some(Boolean) ? <ReorderButton reorder={reorder} onPress={() => setReorder((v) => !v)} /> : null;
  const isBusy = busy || running || list.some((x) => x.busy);
  const isDirty = !!dirty || list.some((x) => x.dirty);
  const close = async () => {
    if (isBusy) return;
    if (isDirty && !(await confirmSheet({ title: "還沒儲存", message: "剛才的修改還沒儲存，要放棄修改嗎？", cancelLabel: "繼續編輯", confirmLabel: "放棄", danger: true }))) return;
    onClose();
  };
  // 鍵盤收起（杜杜龍 2026-12-13 第5款＋第3款，docs/rules/ui-modules.md「鍵盤收起」）：打字時「取消｜⌄ 收鍵盤｜儲存」貼在鍵盤正上方。
  // 一般模式面板本來就貼在鍵盤上方，直接在下方按鈕列中間加「⌄」；至尊模式是整頁面板，交給全站的 KeyboardBarHost 浮在鍵盤上方畫同一列。
  // 打字中還沒改任何字（dirty 明確是 false）時儲存先灰掉，避免想收鍵盤卻誤按儲存。
  const asPage = useModeProfile().sheets === "page";
  const cancelLabel = (hideSave && !hasSlot) || ((hasSlot || dirty !== undefined) && !isDirty) ? "關閉" : "取消";
  const kbSave: KeyboardActions["save"] = onEdit
    ? { label: "編輯", onPress: onEdit }
    : !hideSave && onSave
      ? { label: saveLabel, onPress: onSave, disabled: busy || dirty === false, loading: busy }
      : hasSlot
        ? { label: "儲存", onPress: () => void saveAll(), disabled: isBusy || runnable.length === 0, loading: isBusy && (running || list.some((x) => x.busy)) }
        : undefined;
  const extra = useContext(EditSheetHeadCtx);
  const kbMine = useKeyboardOwner({ inline: !asPage, actions: { cancel: { label: cancelLabel, onPress: () => void close(), disabled: isBusy }, save: kbSave } });
  const hasTop = !!(title || headRight || reorderBtn || extra);
  const room = seen - insets.top - 16 - space.lg * 2 - 24 - (asPage ? 64 : 0) - (hasTop ? chrome.top : 0) - (error ? chrome.err : 0) - chrome.btn;
  const bodyMax = Math.max(96, Math.min(height * 0.68, room));
  return (
    <BottomSheet onClose={close} ownKeyboard>
      <SaveSlot.Provider value={setSlot}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined}>
        {/* title 給空字串＝不顯示大標題（內容第一欄就是標題輸入框時，避免同一個名字出現兩次；杜杜龍 2026-12-04） */}
        {hasTop ? (
          <View style={styles.titleRow} onLayout={measure("top")}>
            {extra}
            <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
              {title}
            </AppText>
            {headRight ?? null}
            {reorderBtn}
          </View>
        ) : null}
        <ScrollView style={{ maxHeight: bodyMax }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {/* 所有編輯面板的區塊一律「預設收起＋超級管理員可調整上下順序」（杜杜龍 2026-12-09、2026-12-11 全站統一）。 */}
          <BlockOrderProvider value={blockOrder}>
            <ReorderHostCtx.Provider value={reorderHost}>
              <SettingsBlocks>{children}</SettingsBlocks>
            </ReorderHostCtx.Provider>
          </BlockOrderProvider>
        </ScrollView>
        {error ? (
          <View onLayout={measure("err")}>
            <NoticeBox tone="danger" text={error} />
          </View>
        ) : null}
        <View style={styles.buttons} onLayout={measure("btn")}>
          <View style={{ flex: 1 }}>
            <Button variant="cancel" label={cancelLabel} fullWidth disabled={isBusy} onPress={close} />
          </View>
          {kbMine ? <KeyboardDismissButton /> : null}
          {onEdit ? (
            <View style={{ flex: 1 }}>
              <Button variant="dangerSolid" label="編輯" icon="create-outline" fullWidth onPress={onEdit} />
            </View>
          ) : !hideSave && onSave ? (
            <View style={{ flex: 1 }}>
              <Button label={saveLabel} icon="save-outline" fullWidth loading={busy} disabled={busy || (kbMine && dirty === false)} onPress={onSave} />
            </View>
          ) : hasSlot ? (
            <View style={{ flex: 1 }}>
              <Button label="儲存" icon="save-outline" fullWidth loading={isBusy && (running || list.some((x) => x.busy))} disabled={isBusy || runnable.length === 0} onPress={() => void saveAll()} />
            </View>
          ) : null}
        </View>
      </KeyboardAvoidingView>
      </SaveSlot.Provider>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  matTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "#FFD43B" },
  body: { gap: space.md, paddingVertical: space.md },
  buttons: { flexDirection: "row", alignItems: "stretch", gap: space.sm, paddingTop: space.sm },
});
