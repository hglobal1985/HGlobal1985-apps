/** 課表上傳提醒：每個月幾號起，自動提醒還沒上傳課表的中心（會長、音控）；下面看得到現在還差哪幾個，也可以馬上提醒一次。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, EmptyState, flashText, FormBlock, ListRow, SegmentTabs, SkeletonRows, Stepper, SwitchRow, Text } from "@kit/ui";
import type { ScheduleRemind, ScheduleRemindAdmin } from "@shared/talk.ts";
import { shiftMonth } from "@shared/time.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { hourSay, remindSay } from "./say.ts";

const AT = "/admin/schedule-remind";
export default function ScheduleRemindPage() {
  return (
    <SettingPage<ScheduleRemind> code="schedule-remind" path={AT}>
      {(v, set) => <Cols left={<Rules v={v} set={set} />} right={<Missing />} />}
    </SettingPage>
  );
}
function Rules({ v, set }: { v: ScheduleRemind; set: (x: Partial<ScheduleRemind>) => void }) {
  return (
    <FormBlock title="自動提醒" hint={remindSay(v)}>
      <SwitchRow icon="notifications-outline" label="自動提醒會長和音控" sub={v.on ? "上傳了就不再提醒" : "現在不會自己提醒，下面可以手動傳"} value={v.on} onChange={(on) => set({ on })} />
      <SegmentTabs options={[{ key: "this", label: "這個月的課表" }, { key: "next", label: "下個月的課表" }]} perRow={2} value={v.target} onChange={(target) => set({ target })} />
      <Stepper label="每個月幾號開始" value={v.startDay} min={1} max={28} unit="號" onChange={(startDay) => set({ startDay })} />
      <Stepper label="之後每隔幾天再提醒" value={v.everyDays} min={0} max={31} unit="天" say={(n) => (n ? `${n} 天` : "不再提醒")} onChange={(everyDays) => set({ everyDays })} />
      <Stepper label="幾點傳" value={v.hour} min={8} max={20} say={hourSay} onChange={(hour) => set({ hour })} />
    </FormBlock>
  );
}
/** 還差哪幾個中心：一次看一個月。 */
function Missing() {
  const { sp } = useTheme();
  const { data: now } = useApi<ScheduleRemindAdmin>(AT, { fresh: 0 });
  const [pick, setPick] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const month = pick ?? now?.month;
  const { data: other, reload } = useApi<ScheduleRemindAdmin>(pick ? withQuery(AT, { month: pick }) : null, { fresh: 0 });
  const data = pick ? other : now;
  if (!now || !month) return <SkeletonRows />;
  const first = now.month;
  const months = now.value.target === "next" ? [shiftMonth(first, -1), first] : [first, shiftMonth(first, 1)];
  const list = data?.missing ?? [];
  const can = list.filter((x) => x.staff.length);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ centers: number; people: number }>("POST", withQuery(AT, { month }));
      flashText(r.centers ? `已經提醒 ${r.centers} 個中心、${r.people} 位` : "沒有人可以提醒");
      if (pick) void reload();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  return (
    <FormBlock title={data ? `還沒上傳的中心（${list.length}）` : "還沒上傳的中心"} hint="按一下打開那個中心，也可以直接幫他上傳。">
      <SegmentTabs options={months.map((m) => ({ key: m, label: `${Number(m.slice(5))} 月` }))} perRow={2} value={month} onChange={(m) => setPick(m === first ? null : m)} />
      {!data ? (
        <SkeletonRows />
      ) : !list.length ? (
        <EmptyState compact icon="checkmark-circle-outline" title={`${Number(month.slice(5))} 月的課表都上傳好了`} />
      ) : (
        <>
          <View>
            {list.map((x) => (
              <ListRow key={x.id} line icon="business-outline" title={x.name} subtitle={x.staff.length ? `會提醒 ${x.staff.length} 位（會長、音控）` : "還沒有會長和音控，提醒不到人"} href={`/center/${x.id}`} />
            ))}
          </View>
          <View style={{ gap: sp(6) }}>
            <Button fullWidth variant="secondary" icon="paper-plane-outline" label={`現在提醒 ${can.length} 個中心`} loading={busy} disabled={!can.length} why={can.length ? undefined : "這些中心都還沒有會長和音控"} onPress={() => void send()} />
            <Text variant="caption" tone="muted">
              同一個中心、同一個月只留一則通知；再提醒一次就把它換新、手機再響一次。
            </Text>
          </View>
        </>
      )}
    </FormBlock>
  );
}
