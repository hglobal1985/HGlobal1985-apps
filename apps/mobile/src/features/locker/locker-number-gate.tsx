import { useState } from "react";
import { View } from "react-native";
import { api, clearApiCache, LOCKER_NAME } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { TextBox } from "@/features/profile/member-fields";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, ErrorView, LoadingLadybug } from "@/ui";
import { flashText } from "@/ui/flash-notice";

type Profile = { memberNumber?: string; memberCountry?: string };
type SaveResult = { ok: boolean; errors?: string[] };

/**
 * 第一次使用 Line儲存櫃：先確認會員編號（杜杜龍 2026-12-12）。儲存櫃網址統一是 /國碼＋會員編號/LINE，所以一定要有正確的編號。
 * 先查會員中心：已經填過 → 顯示出來請會員確認「正確」或「修改」；沒填過 → 請會員填寫（必填、只填數字）。
 * 國碼（ISO 二碼，例 TW）由會員中心依會員的國家自動帶入，不用自己打。儲存＝寫回會員中心的會員編號（和基本資料同一條路）。
 * 確認過就不再出現（伺服器只記「確認過了」，不存編號）。
 */
export function LockerNumberGate({ onDone }: { onDone: () => void }) {
  const { data, error, loading, reload } = useApi<Profile>("/me/central-profile");
  const [edit, setEdit] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (error && !data) return <ErrorView compact message={error} onRetry={reload} />;
  if (!data) return loading ? <LoadingLadybug /> : null;
  const country = (data.memberCountry ?? "").toUpperCase();
  const number = data.memberNumber ?? "";
  const confirm = async () => {
    setBusy(true);
    try {
      await api("POST", "/locker/code-ok");
      flashText("已確認會員編號");
      onDone();
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    const v = value.trim();
    if (!v) return setErr("請填寫會員編號");
    if (!/^\d{3,15}$/.test(v)) return setErr("會員編號只能填數字（不含國碼）");
    setBusy(true);
    setErr(null);
    try {
      const r = await api<SaveResult>("PUT", "/me/central-profile", { changes: [{ key: "member_number", value: v }] });
      if (!r.ok) return setErr(r.errors?.join("、") || "會員中心暫時無法儲存，請稍後再試");
      await api("POST", "/locker/code-ok");
      clearApiCache();
      setEdit(false);
      flashText("已儲存會員編號");
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  };
  const openEdit = () => (setValue(number), setErr(null), setEdit(true));
  return (
    <Card>
      <AppText variant="headline">{number ? "請確認你的會員編號" : "請先填寫會員編號"}</AppText>
      <AppText variant="callout">
        你的{LOCKER_NAME}網址會用「國碼＋會員編號」，例如 learn.hglobal1985.com/TW9475831/LINE。{number ? "請確認下面的編號是不是你的。" : "第一次使用要先填寫（只要一次）。"}
      </AppText>
      {number ? (
        <>
          <AppText selectable style={{ fontSize: 32, lineHeight: 40, fontWeight: "800", letterSpacing: 2, textAlign: "center" }}>
            {country}
            {number}
          </AppText>
          <View style={{ flexDirection: "row", gap: space.sm }}>
            <View style={{ flex: 1 }}>
              <Button variant="secondary" label="修改" icon="create-outline" disabled={busy} onPress={openEdit} fullWidth />
            </View>
            <View style={{ flex: 1 }}>
              <Button label="正確" icon="checkmark" disabled={busy} onPress={() => void confirm()} fullWidth />
            </View>
          </View>
        </>
      ) : (
        <Button label="填寫會員編號" icon="create-outline" onPress={openEdit} fullWidth />
      )}
      {edit ? (
        <EditSheet title="會員編號" onClose={() => setEdit(false)} onSave={() => void save()} dirty={value.trim() !== number} busy={busy} error={err}>
          <View style={{ gap: space.md }}>
            <TextBox label={`會員編號（必填${country ? `，國碼 ${country} 會自動加上` : ""}）`} value={value} onChange={(t) => setValue(t.replace(/\D/g, ""))} placeholder="只填數字，不含國碼" numeric bad={!!err} />
            <AppText variant="caption" tone="muted">
              國碼依你在會員中心的國家自動帶入，不用自己打。儲存後會同步更新會員中心的基本資料，你的清單與書櫃網址也會跟著用新的編號。
            </AppText>
          </View>
        </EditSheet>
      ) : null}
    </Card>
  );
}
