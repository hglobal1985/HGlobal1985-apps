/** 報名統計：哪個月、哪個中心、哪門課有多少人報名。只算人數，全站沒有金額。 */
import { useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Card, CardGrid, Chips, EmptyState, ErrorView, ListRow, Section, Select, SkeletonRows, Text } from "@kit/ui";
import { count } from "@shared/text.ts";
import { monthText } from "@shared/walk/center.ts";
import type { RegStats } from "@shared/walk/order.ts";
import { DayBars } from "../parts/day-bars.tsx";
import { HourBars } from "../parts/hour-bars.tsx";
import { type Meter, Meters } from "../parts/meters.tsx";
import { AdminScreen } from "../screen.tsx";
import { Cols } from "../setting/cols.tsx";

const SPANS = [{ key: "3", label: "最近 3 個月" }, { key: "6", label: "半年" }, { key: "12", label: "一年" }, { key: "24", label: "兩年" }] as const;
const WEEK = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
const PATH = "/admin/reg-stats";
export default function RegStatsPage() {
  const [months, setMonths] = useStay<(typeof SPANS)[number]["key"]>("months", "12");
  const [unit, setUnit] = useStay("unit", "");
  const [series, setSeries] = useStay("series", "");
  // 選單裡有哪些中心、系列：拿沒有篩選的那一份。
  const { data: all } = useApi<RegStats>(withQuery(PATH, { months }), { fresh: 60, keep: true });
  const { data, fail, reload } = useApi<RegStats>(withQuery(PATH, { months, unit: unit || undefined, series: series || undefined }), { fresh: 60, keep: true });
  return (
    <AdminScreen code="reg-stats" onRefresh={reload}>
      <Chips options={SPANS} value={months} onChange={setMonths} scroll />
      <Cols
        min={600}
        left={<Pick label="中心" all="全部中心" value={unit} onChange={setUnit} list={all?.units ?? []} />}
        right={<Pick label="系列" all="全部系列" value={series} onChange={setSeries} list={all?.series ?? []} />}
      />
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows count={6} />
      ) : data.total.orders ? (
        <Body p={data} pickUnit={setUnit} />
      ) : (
        <EmptyState icon="ph-ticket" title="這段時間沒有人報名" body="換一段時間，或把中心、系列改回全部。" />
      )}
    </AdminScreen>
  );
}
function Pick({ label, all, value, onChange, list }: { label: string; all: string; value: string; onChange: (v: string) => void; list: readonly { id: string | null; name: string; n: number }[] }) {
  return <Select label={label} value={value} onChange={onChange} options={[{ key: "", label: all }, ...list.flatMap((x) => (x.id ? [{ key: x.id, label: `${x.name}（${x.n}）` }] : []))]} />;
}
function Body({ p, pickUnit }: { p: RegStats; pickUnit: (id: string) => void }) {
  const { sp } = useTheme();
  const t = p.total;
  const [pick, setPick] = useState<string | null>(null);
  const month = p.months.find((m) => m.month === pick) ?? p.months.at(-1)!;
  const short = (ym: string) => (ym.endsWith("-01") ? `${ym.slice(0, 4)} 年` : `${Number(ym.slice(5))} 月`);
  return (
    <>
      <CardGrid cols={3} gap={10} max={5}>
        {[["報名", t.orders, "筆"], ["不同的人", t.people, "位"], ["已開通", t.ok, "筆"], ["等審核", t.pending, "筆"], ["沒通過或取消", t.back, "筆"]].map(([label, n, one]) => (
          <Card key={label as string} gap={2}>
            <Text variant="caption" tone="muted">
              {label}
            </Text>
            <Text variant="title">
              {count(n as number)}
              <Text variant="caption" tone="muted">
                {` ${one}`}
              </Text>
            </Text>
          </Card>
        ))}
      </CardGrid>
      <Section title="每個月">
        <Card>
          <DayBars label="每個月有幾筆報名" height={110} foot={short} days={p.months.map((m) => ({ day: m.month, v: m.n, say: `${monthText(m.month)}：${m.n} 筆` }))} pick={month.month} onPick={setPick} />
          <Text center>
            <Text bold>{monthText(month.month)}</Text>
            {`：報名 ${month.n} 筆，已開通 ${month.ok} 筆`}
          </Text>
        </Card>
      </Section>
      <Cols
        left={
          <>
            <Top title="各中心" hint="按一個中心，只看那個中心" list={p.units.map((x) => ({ key: x.id ?? x.name, label: x.name, v: x.n, say: `${x.n} 筆・${x.people} 位`, onPress: x.id ? () => pickUnit(x.id!) : undefined }))} />
            <Top title="報名方式" list={p.ways.map((x) => ({ key: x.label, label: x.label, v: x.n, say: `${x.n} 筆` }))} />
            <Section title="星期幾報名">
              <Card gap={0}>
                <Meters list={WEEK.map((label, i) => ({ key: label, label, v: p.weekdays[i]!, say: `${p.weekdays[i]} 筆` }))} />
              </Card>
            </Section>
          </>
        }
        right={
          <>
            <Top title="各課程" hint="按一門課，看報名名單" list={p.courses.map((x) => ({ key: x.id, label: x.title, v: x.n, say: `${x.n} 筆`, sub: [`已開通 ${x.ok}`, x.pending ? `等審核 ${x.pending}` : ""].filter(Boolean).join("・"), path: x.path ? `/course/${x.id}/roster` : null }))} />
            <Top title="各系列" list={p.series.map((x) => ({ key: x.id ?? "none", label: x.name, v: x.n, say: `${x.n} 筆` }))} />
            <Section title="幾點報名">
              <Card>
                <HourBars hours={p.hours} say={(n) => `${n} 筆報名`} empty="還沒有人報名" label="一天裡幾點報名" />
              </Card>
            </Section>
          </>
        }
      />
      <View style={{ paddingTop: sp(4) }}>
        <ListRow icon="download-outline" title="要匯出名單" subtitle="到「報名紀錄 › 審過的」，右上角可以匯出試算表" href="/me/orders" />
      </View>
    </>
  );
}
const FIRST = 8;
function Top({ title, hint, list }: { title: string; hint?: string; list: readonly Meter[] }) {
  const [more, setMore] = useState(false);
  if (!list.length) return null;
  return (
    <Section title={title}>
      <Card gap={0}>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
        <Meters list={more ? list : list.slice(0, FIRST)} />
        {list.length > FIRST ? <Button variant="ghost" label={more ? "收起來" : `全部 ${list.length} 個`} onPress={() => setMore(!more)} /> : null}
      </Card>
    </Section>
  );
}
