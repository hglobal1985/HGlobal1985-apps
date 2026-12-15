import { useState } from "react";
import { api } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { useUiConfig } from "@/state/ui-config";
import { AppText, Button, Check, SegmentTabs } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { ME_TILE_NAMES } from "./me-grid";
import { QUICK_MAX } from "./me-quick";

type G = "meQuickAmway" | "meQuickNewcomer" | "meQuickNon" | "meQuickAll";
const GROUPS: { key: G; label: string }[] = [
  { key: "meQuickAmway", label: "安麗事業經營者" },
  { key: "meQuickNewcomer", label: "安麗會員消費者" },
  { key: "meQuickNon", label: "非安麗會員" },
  { key: "meQuickAll", label: "訪客" },
];

/**
 * 「我」頁工具列「編輯」（超級管理員，杜杜龍 2026-12-15）：替三種身份（＋訪客）各指定前 4 個快捷按鈕的順序。
 * 依勾選的先後排順序；其餘按鈕收在「其他功能」。會員自己按「自訂快捷按鈕」改過的，照他自己的。
 */
export function MeQuickAdminSheet({ onClose }: { onClose: () => void }) {
  const { config, reload } = useUiConfig();
  const pick = (): Record<G, string[]> => ({ meQuickAmway: config.app.meQuickAmway, meQuickNewcomer: config.app.meQuickNewcomer, meQuickNon: config.app.meQuickNon, meQuickAll: config.app.meQuickAll });
  const [orig] = useState(pick);
  const [v, setV] = useState(orig);
  const [g, setG] = useState<G>("meQuickAmway");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(v) !== JSON.stringify(orig);
  const cur = v[g];
  const toggle = (k: string) => {
    if (cur.includes(k)) return setV({ ...v, [g]: cur.filter((x) => x !== k) });
    if (cur.length >= QUICK_MAX) return flashText(`最多 ${QUICK_MAX} 個，請先取消一個`);
    setV({ ...v, [g]: [...cur, k] });
  };
  const save = async () => {
    const short = GROUPS.find((x) => v[x.key].length !== QUICK_MAX);
    if (short) return (setG(short.key), setError(`「${short.label}」要剛好選 ${QUICK_MAX} 個按鈕。`));
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/admin/ui-config", { app: { ...config.app, ...v } });
      reload();
      flashText("已儲存");
      onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <EditSheet title="「我」頁按鈕順序" onClose={onClose} onSave={() => void save()} dirty={dirty} busy={busy} error={error}>
      <AppText variant="caption" tone="muted">
        替每一種身份指定前 {QUICK_MAX} 個快捷按鈕，依勾選的先後排順序；其他按鈕收在「其他功能」。會員自己按「自訂快捷按鈕」改過的，照他自己的設定。
      </AppText>
      <SegmentTabs options={GROUPS} value={g} onChange={setG} />
      <AppText variant="caption" tone="muted">
        目前順序（{cur.length}／{QUICK_MAX}）：{cur.map((k) => ME_TILE_NAMES.find((t) => t.key === k)?.label ?? k).join(" → ") || "（還沒選）"}
      </AppText>
      {ME_TILE_NAMES.map((t) => (
        <Check key={t.key} label={cur.includes(t.key) ? `${cur.indexOf(t.key) + 1}．${t.label}` : t.label} value={cur.includes(t.key)} onChange={() => toggle(t.key)} />
      ))}
      <Button variant="secondary" label="這一組全部取消重選" onPress={() => setV({ ...v, [g]: [] })} fullWidth />
    </EditSheet>
  );
}
