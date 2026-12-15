import { useRef, useState, type ReactNode } from "react";
import { View } from "react-native";
import { api, clearApiCache } from "@/api/client";
import { space } from "@/theme/tokens";
import { AppText, Check } from "@/ui";
import { EditSheet } from "@/features/course-edit/edit-sheet";
import { TextBox } from "@/features/profile/member-fields";

type Profile = { memberNumber?: string; numberAuto?: boolean; numberIdentity?: "business" | "consumer" | "non_amway" | null };

/**
 * 會員編號輸入檢查（串接指令 2026-12-15.2，全站唯一一份）：只能數字、不可 0 開頭（0 開頭是系統自動編號專用）、**沒有位數限制**（各國格式不同，技術上限 20 碼）。
 * 其他原因（和系統編號相同…）以會員中心回的訊息為準，原樣顯示。回傳 null＝可以送出。
 */
export function memberNumberError(v: string): string | null {
  if (!v) return "請填寫會員編號";
  if (!/^\d+$/.test(v)) return "會員編號只能填數字（不含國碼）";
  if (v.startsWith("0")) return "會員編號不可以 0 開頭";
  if (v.length > 20) return "會員編號太長了";
  return null;
}
/** 安麗會員消費者才有的勾選文字（串接指令 2026-12-15.1）：勾了改用系統自動編號，功能照常使用；安麗事業經營者沒有這個選項。 */
export const NUMBER_UNKNOWN_LABEL = "我不知道我的會員編號";
type SaveResult = { ok: boolean; errors?: string[] };

/**
 * 我的最愛「第一次分享」先填會員編號（杜杜龍 2026-12-10）：
 * 按「邀請」時先看會員中心有沒有自己填過的會員編號（系統自動產生的隨機編號不算）；沒有就先彈出這個面板，必填、只能輸入數字（不含國碼）。
 * 儲存＝寫回中央會員資料的「會員編號」（PUT /me/central-profile 的 member_number，和基本資料面板同一條路），
 * 後端同時把這位會員所有清單的網址編號換成新的（舊網址仍可開）；存好才打開邀請面板。按取消就不分享。
 * 會員編號新規則（串接指令 2026-12-15.1）：有本人輸入的編號、或正在用系統自動編號（非安麗會員、勾過「不知道編號」的消費者）就不擋；
 * 安麗會員消費者的面板多一個「我不知道我的會員編號」勾選（勾了不用填，改用系統自動編號）；安麗事業經營者一定要自己輸入。
 * 用法：const gate = useMemberNumberGate(); 邀請鈕的 beforeOpen={gate.check}，畫面放 {gate.sheet}。
 */
/** 面板文字：預設是「我的最愛第一次分享」；邀請連結（杜杜龍 2026-12-15）用 INVITE_GATE_TEXT。 */
export type GateText = { title: string; body: string };
const LIST_GATE_TEXT: GateText = { title: "分享前先填會員編號", body: "第一次分享清單，要先填你的安麗會員編號：分享網址會用它（例如 learn.hglobal1985.com/你的編號/清單名稱），也會同步存到會員中心的基本資料。" };
export const INVITE_GATE_TEXT: GateText = { title: "分享前先填會員編號", body: "你分享出去的網址會帶上你的邀請碼（國碼＋安麗會員編號，例如 TW9475831）：朋友用這個連結註冊時，「如何得知本App？」會自動填好「朋友介紹：你的名字」。會員編號也會同步存到會員中心的基本資料。" };
export function useMemberNumberGate(onSaved?: () => Promise<unknown> | void, text: GateText = LIST_GATE_TEXT): { check: () => Promise<boolean>; sheet: ReactNode } {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [consumer, setConsumer] = useState(false);
  const [unknown, setUnknown] = useState(false);
  const done = useRef<((ok: boolean) => void) | null>(null);
  const finish = (ok: boolean) => {
    setOpen(false);
    done.current?.(ok);
    done.current = null;
  };
  const check = async (): Promise<boolean> => {
    const p = await api<Profile>("GET", "/me/central-profile").catch(() => null);
    if (!p || p.memberNumber || p.numberAuto) return true; // 測試身分或讀不到會員中心：不擋（後端仍會把關）
    setConsumer(p.numberIdentity === "consumer");
    setUnknown(false);
    setValue("");
    setError(null);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      done.current = resolve;
    });
  };
  const save = async () => {
    const v = value.trim();
    const bad = unknown ? null : memberNumberError(v);
    if (bad) return setError(bad);
    setBusy(true);
    setError(null);
    try {
      if (unknown) await api("PUT", "/me/number-unknown", { value: true });
      else {
        const r = await api<SaveResult>("PUT", "/me/central-profile", { changes: [{ key: "member_number", value: v }] });
        if (!r.ok) return setError(r.errors?.join("、") || "會員中心暫時無法儲存，請稍後再試");
      }
      clearApiCache();
      await onSaved?.();
      finish(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "儲存失敗");
    } finally {
      setBusy(false);
    }
  };
  const sheet = open ? (
    <EditSheet title={text.title} onClose={() => finish(false)} onSave={() => void save()} dirty={!!value.trim() || unknown} busy={busy} error={error} saveLabel="儲存並分享">
      <View style={{ gap: space.md }}>
        <AppText variant="callout">{text.body}</AppText>
        <TextBox label="會員編號（必填）" value={unknown ? "" : value} onChange={(t) => setValue(t.replace(/\D/g, ""))} placeholder={unknown ? "不用填" : "只填數字，不含國碼"} numeric bad={!!error && !unknown} disabled={unknown} />
        {consumer ? <Check label={NUMBER_UNKNOWN_LABEL} value={unknown} onChange={(v) => (setUnknown(v), setError(null))} /> : null}
      </View>
    </EditSheet>
  ) : null;
  return { check, sheet };
}
