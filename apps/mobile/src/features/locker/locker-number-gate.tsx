import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, clearApiCache, LOCKER_NAME } from "@/api/client";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { TextBox } from "@/features/profile/member-fields";
import { useApi } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, Check, ErrorView, LoadingLadybug } from "@/ui";
import { memberNumberError, NUMBER_UNKNOWN_LABEL } from "@/features/my-lists/member-number-gate";
import { flashText } from "@/ui/flash-notice";

type Profile = { memberNumber?: string; memberCountry?: string; numberAuto?: boolean; numberIdentity?: "business" | "consumer" | "non_amway" | null };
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
  const [unknown, setUnknown] = useState(false);
  // 系統自動編號（非安麗會員、勾過「不知道編號」的消費者；串接指令 2026-12-15.1）：不顯示、不能改，也不用確認，直接放行。
  const auto = data?.numberAuto === true;
  useEffect(() => {
    if (!auto) return;
    void api("POST", "/locker/code-ok").then(onDone, () => undefined);
  }, [auto]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error && !data) return <ErrorView compact message={error} onRetry={reload} />;
  if (!data) return loading ? <LoadingLadybug /> : null;
  if (auto) return <LoadingLadybug />;
  const consumer = data.numberIdentity === "consumer";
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
    const bad = unknown ? null : memberNumberError(v);
    if (bad) return setErr(bad);
    setBusy(true);
    setErr(null);
    try {
      if (unknown) await api("PUT", "/me/number-unknown", { value: true });
      else {
        const r = await api<SaveResult>("PUT", "/me/central-profile", { changes: [{ key: "member_number", value: v }] });
        if (!r.ok) return setErr(r.errors?.join("、") || "會員中心暫時無法儲存，請稍後再試");
      }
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
  const openEdit = () => (setValue(number), setUnknown(false), setErr(null), setEdit(true));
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
        <EditSheet title="會員編號" onClose={() => setEdit(false)} onSave={() => void save()} dirty={value.trim() !== number || unknown} busy={busy} error={err}>
          <View style={{ gap: space.md }}>
            <TextBox label={`會員編號（必填${country ? `，國碼 ${country} 會自動加上` : ""}）`} value={unknown ? "" : value} onChange={(t) => setValue(t.replace(/\D/g, ""))} placeholder={unknown ? "不用填" : "只填數字，不含國碼"} numeric bad={!!err && !unknown} disabled={unknown} />
            {consumer ? <Check label={NUMBER_UNKNOWN_LABEL} value={unknown} onChange={(v) => (setUnknown(v), setErr(null))} /> : null}
            <AppText variant="caption" tone="muted">
              國碼依你在會員中心的國家自動帶入，不用自己打。儲存後會同步更新會員中心的基本資料，你的清單網址也會跟著用新的編號。
            </AppText>
          </View>
        </EditSheet>
      ) : null}
    </Card>
  );
}
