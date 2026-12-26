/**
 * 一般的設定頁：讀設定、改草稿、按「發布」才生效、修改紀錄與還原都包好了，只要寫欄位。
 *   <SettingPage<ShareTexts> code="share">{(v, set) => <Field value={v.line} onChange={(line) => set({ line })} />}</SettingPage>
 * code＝pages/admin.ts 登記的代碼；伺服器在 domains/admin/settings.ts 的 GROUPS 加一行。
 */
import { useMemo, useState, type ReactNode } from "react";
import { api, useApi } from "@kit/data";
import { ErrorView, flashText, IconButton, lazyPart, SkeletonRows } from "@kit/ui";
import { AdminScreen } from "../screen.tsx";
import { useDraft } from "./draft.ts";
import { SaveBar } from "./save-bar.tsx";

const LogSheet = lazyPart(() => import("./log-sheet"));
type Got<T> = { value: T; ver: unknown };

export function SettingPage<T extends object>({ code, group = code, path: own, note, why, onRefresh, children }: { code: string; group?: string; /** 有自己的讀寫網址（好幾項設定放在同一頁的）。 */ path?: string; /** 儲存列上說這次改了什麼。 */ note?: (v: T, live: T) => string; /** 還不能發布的原因。 */ why?: (v: T, live: T) => string | undefined; /** 頁面上另外有資料的（現況、清單），下拉更新時一起重抓。 */ onRefresh?: () => unknown; children: (v: T, set: (patch: Partial<T>) => void, live: T) => ReactNode }) {
  const path = own ?? `/admin/settings/${group}`;
  const { data, fail, loading, reload } = useApi<Got<T>>(path, { fresh: 0 });
  const from = useMemo(() => data && { value: data.value, ver: data.ver }, [data]);
  const d = useDraft<T, unknown>({ path, from, send: (value, ver) => api("PUT", path, { change: value, ver }) });
  const [log, setLog] = useState(false);
  const { value, live } = d;
  return (
    <AdminScreen
      code={code}
      onRefresh={() => Promise.all([reload(), onRefresh?.()])}
      right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => (d.dirty ? flashText("先發布或放棄這次的修改", "bad") : setLog(true))} />}
      footer={d.dirty && value && live ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} note={note?.(value, live)} why={why?.(value, live)} /> : undefined}
    >
      {value && live ? children(value, (patch) => d.set((old) => ({ ...old, ...patch })), live) : loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />}
      {log ? <LogSheet group={group} path={path} onClose={() => setLog(false)} /> : null}
    </AdminScreen>
  );
}
