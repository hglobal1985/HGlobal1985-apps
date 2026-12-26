/** 後台「雲端檔案」：誰用了多少、每一級獎銜多大、個別指定、檔案的規則。後兩種設定改了要按發布才生效。 */
import { useMemo, useState } from "react";
import { api, useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { ErrorView, flashText, IconButton, lazyPart, SegmentTabs, SkeletonRows } from "@kit/ui";
import type { LockerAdmin } from "@shared/locker.ts";
import type { LockerSettings } from "@shared/settings/talk.ts";
import { AdminScreen } from "../screen.tsx";
import { useDraft } from "../setting/draft.ts";
import { SaveBar } from "../setting/save-bar.tsx";
import { Usage } from "./usage.tsx";

const Space = lazyPart(() => import("./space"));
const Given = lazyPart(() => import("./given"));
const Rules = lazyPart(() => import("./rules"));
const LogSheet = lazyPart(() => import("../setting/log-sheet"));
const AT = "/admin/locker";
const TABS = [
  { key: "usage", label: "誰用了多少" },
  { key: "space", label: "空間多大" },
  { key: "given", label: "個別指定" },
  { key: "rules", label: "檔案規則" },
] as const;

export default function LockerAdminPage() {
  const { data, fail, loading, reload } = useApi<LockerAdmin>(AT, { fresh: 0 });
  const from = useMemo(() => data && { value: data.set, ver: data.ver }, [data]);
  const d = useDraft<LockerSettings, number>({ path: AT, from, send: (change, ver) => api("PUT", AT, { change, ver }) });
  const [tab, setTab] = useState<(typeof TABS)[number]["key"]>("usage");
  const [log, setLog] = useState(false);
  const { sz } = useTheme();
  const wide = useLayout().width >= sz(620);
  const { value: v } = d;
  const set = (x: Partial<LockerSettings>) => d.set((old) => ({ ...old, ...x }));
  return (
    <AdminScreen
      code="locker"
      onRefresh={reload}
      right={<IconButton icon="time-outline" label="修改紀錄" onPress={() => (d.dirty ? flashText("先發布或放棄這次的修改", "bad") : setLog(true))} />}
      footer={d.dirty ? <SaveBar dirty saving={d.saving} error={d.error} save={d.save} drop={d.drop} /> : undefined}
    >
      {data && v ? (
        <>
          <SegmentTabs options={TABS} value={tab} onChange={setTab} perRow={wide ? 4 : 2} />
          {tab === "usage" ? <Usage used={data.used} /> : tab === "space" ? <Space v={v} set={set} ranks={data.ranks} /> : tab === "given" ? <Given /> : <Rules v={v} set={set} />}
        </>
      ) : loading ? (
        <SkeletonRows />
      ) : (
        <ErrorView fail={fail!} onRetry={reload} />
      )}
      {log ? <LogSheet group="locker" path={AT} onClose={() => setLog(false)} /> : null}
    </AdminScreen>
  );
}
