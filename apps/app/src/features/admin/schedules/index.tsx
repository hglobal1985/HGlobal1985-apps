/** 課表：這個月哪些中心還沒上傳、看一整年的紀錄；可以直接幫中心上傳，也可以去提醒他們。 */
import { useState } from "react";
import { useApi, withQuery } from "@kit/data";
import { ErrorView, lazyPart, ListRow, SegmentTabs, SkeletonRows, today } from "@kit/ui";
import type { ScheduleBoard } from "@shared/walk/center.ts";
import { AdminScreen } from "../screen.tsx";
import { Month } from "./month.tsx";
import { shift } from "./shift.ts";
import { Year } from "./year.tsx";

const EditMonth = lazyPart(() => import("@/features/centers/edit-month"));
const BOARD = "/admin/schedules";
export type Row = ScheduleBoard["centers"][number];

export default function SchedulesPage() {
  const now = today().slice(0, 7);
  const [tab, setTab] = useState<"month" | "year">("month");
  const [ym, setYm] = useState(now);
  /** 一年的那一頁看到哪一個月為止：先看到下個月。 */
  const [end, setEnd] = useState(shift(now, 1));
  const [edit, setEdit] = useState<{ at: Row; ym: string } | null>(null);
  // 一次拿一整年；要看的月份在裡面就不用再問。
  const until = tab === "year" ? end : ym > shift(now, 1) || ym <= shift(now, -11) ? ym : shift(now, 1);
  const { data, fail, reload } = useApi<ScheduleBoard>(withQuery(BOARD, { month: until === shift(now, 1) ? undefined : until }), { fresh: 0, keep: true });
  // 上傳完名單會重抓：面板要看新的那一份，不可以還寫著「還沒有課表」。
  const at = edit && (data?.centers.find((x) => x.id === edit.at.id) ?? edit.at);
  const open = (at: Row, month: string) => setEdit({ at, ym: month });
  return (
    <AdminScreen code="schedules" onRefresh={reload}>
      <SegmentTabs options={[{ key: "month", label: "一個月一個月看" }, { key: "year", label: "歷年紀錄" }]} perRow={2} value={tab} onChange={setTab} />
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} />
      ) : tab === "month" ? (
        <Month data={data} ym={ym} now={now} onMonth={setYm} onEdit={open} />
      ) : (
        <Year data={data} end={end} now={now} onEnd={setEnd} onEdit={open} />
      )}
      <ListRow icon="notifications-outline" title="提醒還沒上傳的中心" subtitle="自動提醒幾號開始、現在馬上提醒一次" href="/admin/schedule-remind" />
      {edit && at ? (
        <EditMonth
          id={at.id}
          url={`/centers/${at.id}`}
          name={at.name}
          start={edit.ym}
          list={Object.entries(at.months).map(([k, m]) => ({ ym: k, pic: m.pic }))}
          onDone={() => undefined}
          onClose={() => setEdit(null)}
        />
      ) : null}
    </AdminScreen>
  );
}
