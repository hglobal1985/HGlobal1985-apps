/** 有沒有送到：多少人開了通知、最近七天送到幾次、哪一種手機、信寄出去幾封。 */
import { useState } from "react";
import { View } from "react-native";
import { Card, CardGrid, EmptyState, Fold, FormBlock, ListRow, Text } from "@kit/ui";
import type { NoticeHealth } from "@shared/talk.ts";
import { addDays, twDay } from "@shared/time.ts";
import { CHECK } from "@/features/notices/push-check.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { Cols } from "../setting/cols.tsx";
import { MAIL_KIND, VENDOR } from "./say.ts";

const PHONES = [["ios", "iPhone、iPad"], ["android", "安卓手機"], ["desk", "電腦"]] as const;
const num = (n: number): string => n.toLocaleString("en-US");
export default function Sent({ x }: { x: NoticeHealth }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(twDay(), i - 6));
  const [pick, setPick] = useState(days[6]!);
  const of = (day: string) => x.days.find((d) => d.day === day) ?? { day, ok: 0, fail: 0, gone: 0 };
  const sum = x.days.reduce((a, d) => ({ ok: a.ok + d.ok, fail: a.fail + d.fail, gone: a.gone + d.gone }), { ok: 0, fail: 0, gone: 0 });
  const all = sum.ok + sum.fail;
  const day = of(pick);
  const short = `${Number(pick.slice(5, 7))} 月 ${Number(pick.slice(8))} 日`;
  return (
    <>
      <CardGrid min={104} max={3} gap={8}>
        <Num v={num(x.people)} label="位開了通知" />
        <Num v={num(x.devices)} label="支手機、電腦" />
        <Num v={all ? `${Math.floor((sum.ok / all) * 100)}%` : "—"} label="七天內送到" />
      </CardGrid>
      <Cols
        left={
          <FormBlock title="最近七天" hint="換手機、移掉 App 的會自動清掉，不算沒送到。">
            <DayBars label="最近七天每天送到幾次" days={days.map((d) => ({ day: d, v: of(d).ok, say: `${d.slice(5).replace("-", "/")} 送到 ${of(d).ok} 次` }))} pick={pick} onPick={setPick} />
            <Text variant="callout">{`${short}：送到 ${num(day.ok)} 次、沒送到 ${num(day.fail)} 次${day.gone ? `，清掉 ${num(day.gone)} 支舊手機` : ""}`}</Text>
          </FormBlock>
        }
        right={
          <>
            <FormBlock title="用什麼收">
              {x.vendors.length ? (
                <View>
                  {x.vendors.map((v, i) => (
                    <ListRow key={v.vendor} line={i < x.vendors.length - 1} title={VENDOR[v.vendor] ?? v.vendor} subtitle={v.ok + v.fail ? `七天內送到 ${num(v.ok)} 次${v.fail ? `、沒送到 ${num(v.fail)} 次` : ""}` : "這七天沒有傳過"} right={<Text bold>{`${num(v.devices)} 支`}</Text>} />
                  ))}
                </View>
              ) : (
                <EmptyState compact icon="notifications-off-outline" title="還沒有人打開手機通知" />
              )}
            </FormBlock>
            <FormBlock title="Email（七天內）">
              {x.mails.length ? (
                <View>
                  {x.mails.map((m, i) => (
                    <ListRow key={m.kind} line={i < x.mails.length - 1} title={MAIL_KIND[m.kind] ?? m.kind} subtitle={m.fail ? `${num(m.fail)} 封沒寄成` : "都寄出去了"} right={<Text bold>{`${num(m.ok)} 封`}</Text>} />
                  ))}
                </View>
              ) : (
                <EmptyState compact icon="mail-outline" title="這七天沒有寄信" />
              )}
            </FormBlock>
            <Fold title="有人說手機沒跳通知" sub="送到了卻沒出現，請他檢查這幾項">
              {PHONES.map(([os, name]) => (
                <View key={os} style={{ gap: 4 }}>
                  <Text bold>{name}</Text>
                  {CHECK[os].map((x, i) => (
                    <Text key={x} variant="callout">{`${i + 1}. ${x}`}</Text>
                  ))}
                </View>
              ))}
              <Text variant="caption" tone="muted">
                他也可以在「我的 › 設定 › 通知設定」按「傳一則測試通知給我」，馬上看到每一台有沒有送到。
              </Text>
            </Fold>
          </>
        }
      />
    </>
  );
}
function Num({ v, label }: { v: string; label: string }) {
  return (
    <Card gap={0}>
      <Text variant="title">{v}</Text>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
    </Card>
  );
}
