/**
 * 繳作業系統的「一句話提示」（杜杜龍 2026-12-02：本 App 所有提示視窗一律用專屬元件 GameDialog，不用共用的白色小卡片）。
 * 這個檔案蓋掉共用的 packages/ui/src/ui/flash-notice.tsx（`@/` 先找 App 自己的 src）：共用元件裡呼叫的 flashText／showFlash 也會一起變成 GameDialog。
 * 對外介面與共用版相同（showFlash、flashText、FlashHost、FLASH_ICON…）；FlashHost 放在根版面一次（kit.tsx 的 Hosts）。
 * 成功提示 2.5 秒後自動關閉；失敗提示要按「好」（或點遮罩）才關閉，才不會沒看到錯誤。
 */
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { GameDialog } from "@/lib/game-dialog";

export type FlashContent = { icon?: ReactNode; title: string; body?: string; holdMs?: number; bad?: boolean };

export const FLASH_W = 190;
export const FLASH_H = 184;
export const FLASH_ICON = 51;

let current: (FlashContent & { id: number }) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

const BAD = /無法|失敗|錯誤|不能|不正確|過期|已存在|不足|逾時|還不能|不夠/;

export function showFlash(content: FlashContent): void {
  current = { ...content, id: Date.now() + Math.random() };
  emit();
}

/** 一句話提示：太長的句子在第一個標點切成「標題＋說明」（冒號後緊接數字像 7:00 不切）。 */
export function flashText(text: string): void {
  const m = /^(.{2,14}?)(?:[，,。；;：]|:(?!\d))\s*(.+)$/.exec(text);
  const title = m && text.length > 12 ? m[1]! : text;
  const body = m && text.length > 12 ? m[2] : undefined;
  showFlash({ title, body, bad: BAD.test(text) });
}

function dismiss() {
  current = null;
  emit();
}

export function FlashHost() {
  const cur = useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => current,
    () => current,
  );
  const bad = cur ? (cur.bad ?? BAD.test(cur.title + (cur.body ?? ""))) : false;
  useEffect(() => {
    if (!cur || bad) return;
    const t = setTimeout(() => { if (current?.id === cur.id) dismiss(); }, 2500);
    return () => clearTimeout(t);
  }, [cur, bad]);
  return (
    <GameDialog
      open={!!cur}
      emoji={bad ? "⚠️" : "✅"}
      title={cur?.title ?? ""}
      message={cur?.body}
      actions={[{ label: "好", onPress: dismiss }]}
      onClose={dismiss}
    />
  );
}
