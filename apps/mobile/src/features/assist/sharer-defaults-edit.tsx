import { useState } from "react";
import { TextInput } from "react-native";
import { api } from "@/api/client";
import { FieldBox, MemberEditSheet, type MemberKey, type MemberVals } from "@/features/profile/member-fields";
import { useTheme } from "@/theme/theme";
import { type } from "@/theme/tokens";
import { flashText } from "@/ui/flash-notice";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/** personId＝中央「非會員人名簿」上的編號（還沒進人名簿＝null）；aliases＝其他寫法。 */
export type SharerDefaultsDetail = { name: string; vals: MemberVals & { nonAmway: boolean }; rankOptions: { value: string; label: string }[]; personId?: string | null; displayName?: string | null; aliases?: string[] };

const MEMBER_KEYS: MemberKey[] = ["legal", "title", "rank", "system", "center", "plat", "diam", "amg", "join"];

/**
 * 非會員上台者的基本資料（串接指令 2026-12-11.7：正本在中央「非會員人名簿」，杜杜龍 2026-12-11 決定）：超級管理員在人物頁點沒綁定會員的上台者名字或獎銜就打開。
 * 畫面和規則一律用會員資料共用模組 MemberEditSheet（和代填會員資料、會員自己的面板一模一樣），下方多一格「其他寫法」（一行一個）。
 * 儲存＝寫中央人名簿（後端 PUT /admin/sharers/defaults）：名字或其他寫法已經是別人的 → 顯示「這個名字已經是○○的名字或其他寫法」；
 * 欄位不合 → 那一格橘框；其他失敗一律當作沒有權限。綁定會員後改以會員中心為準。
 */
export function SharerDefaultsSheet({ detail, avatarUrl, onClose, onSaved, showStatus }: { detail: SharerDefaultsDetail; avatarUrl?: string | null; showStatus?: boolean; onClose: () => void; onSaved: () => void }) {
  const { nonAmway: startNon, ...start } = detail.vals;
  const startAliases = (detail.aliases ?? []).join("\n");
  const [v, setV] = useState<MemberVals>(start);
  const [nonAmway, setNonAmway] = useState(startNon);
  const [aliases, setAliases] = useState(startAliases);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bad, setBad] = useState<string | null>(null);
  const aliasList = (t: string) => t.split("\n").map((x) => x.trim()).filter(Boolean);
  const dirty = nonAmway !== startNon || aliasList(aliases).join("\n") !== aliasList(startAliases).join("\n") || (Object.keys(start) as (keyof MemberVals)[]).some((k) => v[k].trim() !== start[k].trim());
  const save = async () => {
    // 只有超級管理員能打開這個面板：必填沒填也能儲存（杜杜龍 2026-12-10）。
    setBusy(true);
    setError(null);
    setBad(null);
    try {
      await api("PUT", "/admin/sharers/defaults", { name: detail.name, vals: { ...v, nonAmway }, aliases: aliasList(aliases) });
      flashText("已更新人名簿");
      onSaved();
    } catch (e) {
      const err = e as Error & { code?: string };
      if (err.code?.startsWith("invalid_field:")) setBad(err.code.slice("invalid_field:".length));
      if (err.code === "duplicate_name") setBad("aliases");
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <MemberEditSheet
      status={showStatus ? "guest" : undefined}
      couple={showStatus ? { name: detail.name } : undefined}
      onClose={onClose}
      onSave={save}
      dirty={dirty}
      busy={busy}
      error={error}
      vals={v}
      start={start}
      onChange={(patch) => setV((st) => ({ ...st, ...patch }))}
      name={detail.name}
      avatarUrl={avatarUrl}
      rankOptions={detail.rankOptions}
      showAmway={!nonAmway}
      amway={{ nonAmway, onToggle: () => setNonAmway((x) => !x) }}
      // 上台者和會員一樣的基本資料版面（杜杜龍 2026-12-15）：最上面身份列＋重選身份；沒勾非安麗會員＝預設「安麗事業經營者」。
      identity={{ ask: false, onPick: (id) => setNonAmway(id === "non") }}
      bad={bad && (MEMBER_KEYS as string[]).includes(bad) ? [bad as MemberKey] : []}
      after={<AliasesBox value={aliases} onChange={setAliases} bad={bad === "aliases"} />}
    />
  );
}

/** 其他寫法（簡稱、英文名、常見錯字；一行一個，最多 20 個）：打這些名字也找得到這個人。 */
function AliasesBox({ value, onChange, bad }: { value: string; onChange: (v: string) => void; bad?: boolean }) {
  const { c } = useTheme();
  const lines = Math.min(6, Math.max(2, value.split("\n").length + 1));
  return (
    <FieldBox label="其他寫法（一行一個：簡稱、英文名、常見錯字）" bad={bad} height={26 + lines * 22} column>
      <TextInput {...NO_AUTOFILL}
        multiline
        value={value}
        onChangeText={onChange}
        placeholder="例如：Matte"
        placeholderTextColor={c.textMuted}
        accessibilityLabel="其他寫法"
        style={[type.body, { flex: 1, minHeight: lines * 22, color: c.text, textAlignVertical: "top", paddingVertical: 2, outlineStyle: "none" } as never]}
      />
    </FieldBox>
  );
}
