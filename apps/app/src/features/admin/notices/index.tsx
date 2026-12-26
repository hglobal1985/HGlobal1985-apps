/** 後台「溝通 › 通知設定」：每一種通知怎麼提醒、什麼時候不打擾、有沒有送到、每月學習報告。改了要按發布才生效。 */
import { useMemo, useState } from "react";
import { api, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { ErrorView, flashText, IconButton, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { NoticeAdmin, NoticeRules } from "@shared/talk.ts";
import { AdminScreen } from "../screen.tsx";
import { useDraft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";
import { Kinds } from "./kinds.tsx";

const Hours = lazyPart(() => import("./hours"));
const Sent = lazyPart(() => import("./sent"));
const Report = lazyPart(() => import("./report"));
const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const AT = "/admin/notices";
const TABS = [
  { key: "kinds", label: "每一種通知" },
  { key: "hours", label: "什麼時候響" },
  { key: "sent", label: "有沒有送到" },
  { key: "report", label: "學習報告" },
] as const;

export default function NoticeAdminPage() {
  const { data, fail, loading, reload } = useApi<NoticeAdmin>(AT, { fresh: 0 });
  const from = useMemo(() => data && { value: data.rules, ver: data.ver }, [data]);
  const d = useDraft<NoticeRules, number>({ path: AT, from, send: (change, ver) => api("PUT", AT, { change, ver }) });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("kinds");
  const [log, setLog] = useState(false);
  const { sz } = useTheme();
  const wide = useLayout().width >= sz(620);
  const { value: v } = d;
  const set = (x: Partial<NoticeRules>) => d.set((old) => ({ ...old, ...x }));
  return (
    <AdminScreen
      code="notices"
      onRefresh={reload}
      right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => (d.dirty ? flashText("先發布或放棄這次的修改", "bad") : setLog(true))} />}
      footer={d.dirty ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} /> : undefined}
    >
      {data && v ? (
        <>
          <SegmentTabs options={TABS} value={tab} onChange={setTab} perRow={wide ? 4 : 2} />
          {tab === "kinds" ? <Kinds rows={data.rows} v={v} set={set} /> : tab === "hours" ? <Hours v={v} set={set} /> : tab === "sent" ? <Sent x={data.health} /> : <Report v={v.monthly} set={(m) => set({ monthly: { ...v.monthly, ...m } })} x={data.monthly} />}
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {log ? <LogSheet group="notices" path={AT} onClose={() => setLog(false)} /> : null}
    </AdminScreen>
  );
}
