/** 修改紀錄：誰在什麼時候改了什麼，可以還原到任何一次。設定頁共用（伺服器：/admin/settings/:group/log）。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { BottomSheet, Button, EmptyState, ErrorView, flashText, ListRow, Pill, SkeletonRows, undoBar, type UndoInfo } from "@kit/ui";
import type { SettingChange } from "@shared/audience.ts";
import { agoText } from "@shared/time.ts";

export default function LogSheet({ group, path, onClose }: { group: string; /** 還原以後要重抓的。 */ path: string; onClose: () => void }) {
  const url = `/admin/settings/${group}/log`;
  const { data, fail, loading, reload } = useApi<{ items: SettingChange[] }>(url, { fresh: 0 });
  const [busy, setBusy] = useState<string | null>(null);
  const back = async (x: SettingChange) => {
    setBusy(x.id);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("POST", `/admin/settings/${group}/back`, { id: x.id });
      void refresh(path, url);
      onClose();
      undoBar(undo, () => refresh(path, url));
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(null);
    }
  };
  return (
    <BottomSheet title="修改紀錄" subtitle="按「還原」就回到那一次的樣子" tall onClose={onClose}>
      {loading ? <SkeletonRows /> : fail && !data ? <ErrorView fail={fail} onRetry={reload} /> : !data?.items.length ? <EmptyState compact icon="time-outline" title="還沒有人改過" /> : null}
      {data?.items.map((x) => (
        <ListRow
          key={x.id}
          line
          title={x.text}
          titleLines={3}
          subtitle={[x.by || "系統", agoText(x.at)].filter(Boolean).join("・")}
          right={x.now ? <Pill tone="success" label="現在用這個" /> : <Button size="small" variant="secondary" label="還原" loading={busy === x.id} disabled={!!busy} onPress={() => void back(x)} />}
        />
      ))}
    </BottomSheet>
  );
}
