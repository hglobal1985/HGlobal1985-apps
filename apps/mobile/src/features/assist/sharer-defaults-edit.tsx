import { useState } from "react";
import { api } from "@/api/client";
import { MemberEditSheet, type MemberVals } from "@/features/profile/member-fields";
import { flashText } from "@/ui/flash-notice";

export type SharerDefaultsDetail = { name: string; vals: MemberVals & { nonAmway: boolean }; rankOptions: { value: string; label: string }[] };

/**
 * 非會員上台者的預設基本資料（杜杜龍 2026-12-10）：超級管理員在人物頁點沒綁定會員的上台者名字或獎銜就打開。
 * 畫面和規則一律用會員資料共用模組 MemberEditSheet（和代填會員資料、會員自己的面板一模一樣）；資料存在本站 sharer_defaults，
 * 人物頁、人物清單、課程列表與教材列的獎銜／職稱都會用它（教材上手動填的仍優先）。綁定會員後改以會員中心為準。
 */
export function SharerDefaultsSheet({ detail, avatarUrl, onClose, onSaved, showStatus }: { detail: SharerDefaultsDetail; avatarUrl?: string | null; showStatus?: boolean; onClose: () => void; onSaved: () => void }) {
  const { nonAmway: startNon, ...start } = detail.vals;
  const [v, setV] = useState<MemberVals>(start);
  const [nonAmway, setNonAmway] = useState(startNon);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = nonAmway !== startNon || (Object.keys(start) as (keyof MemberVals)[]).some((k) => v[k].trim() !== start[k].trim());
  const save = async () => {
    // 只有超級管理員能打開這個面板：必填沒填也能儲存（杜杜龍 2026-12-10）。
    setBusy(true);
    setError(null);
    try {
      await api("PUT", "/admin/sharers/defaults", { name: detail.name, vals: { ...v, nonAmway } });
      flashText("已更新預設基本資料");
      onSaved();
    } catch (e) {
      setError((e as Error).message);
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
      bad={[]}
    />
  );
}
