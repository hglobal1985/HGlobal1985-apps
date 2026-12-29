/** 問 AI › AI 出題：扭蛋和「全部題目」裡的題目。總開關、每一堂至少幾題、每一位講師有哪些；點一位進去改（qs-person.tsx）。 */
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useApi, withQuery } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Avatar, Button, Card, EmptyState, ErrorView, Field, ListRow, Pill, Section, SkeletonRows, Stepper, SwitchRow, Text } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import { ASK_LEAST } from "@shared/ask-rules.ts";
import type { AskQHome } from "@shared/asks.ts";
import { norm } from "@shared/text.ts";
import { useLate } from "../../chat/late.ts";
import { AskScreen, type Change } from "./part.tsx";
import { QsPerson } from "./qs-person.tsx";

export const QS_AT = "/admin/ask/qs";
const personAt = (id: string): string => `/admin/ask/qs?who=${encodeURIComponent(id)}`;
export default function AskQs() {
  const { who } = useLocalSearchParams<{ who?: string }>();
  return who ? <QsPerson key={who} id={who} /> : <All />;
}
/** 差多少、要花多少：打開以前先看得到金額。 */
const bill = (x: AskQHome): string => `${x.lack.talks} 堂還沒出夠，總共差 ${x.lack.qs} 題，全部出完大約 ${moneyText(Math.max(0.01, x.usd))}`;
function All() {
  const [q, setQ] = useState("");
  const late = useLate(q.trim());
  const path = withQuery(QS_AT, { q: late });
  const { data, fail, loading, reload } = useApi<AskQHome>(path, { fresh: 0, poll: 60, keep: true });
  const people = (data?.people ?? []).filter((x) => !late || norm(x.name).includes(norm(late)));
  return (
    <AskScreen title="AI 出題" onRefresh={reload}>
      {(v, change, busy) =>
        !data ? (
          loading ? <SkeletonRows /> : <ErrorView fail={fail!} onRetry={reload} />
        ) : (
          <>
            <Card gap={10}>
              <SwitchRow label={v.makes ? "AI 自動出題中" : "AI 還沒開始出題"} sub={v.makes ? "有新的課就自己讀逐字稿、自己出題" : "打開以後，AI 會讀每一堂的逐字稿，把題目出夠"} value={v.makes} disabled={busy} onChange={(makes) => void change({ makes }).then(() => reload())} />
              <Text bold tone={data.lack.talks && !v.makes ? "danger" : undefined}>
                {!data.lack.talks ? "每一堂都出夠了" : v.makes ? `正在出題，每十分鐘出 12 堂：${bill(data)}` : `${bill(data)}。打開才會開始花，用 Claude 的額度。`}
              </Text>
              {data.rest ? (
                <Text variant="callout" bold tone="danger">
                  {data.rest}
                </Text>
              ) : null}
              <Text variant="callout" tone="muted">
                {`現在有 ${data.all.talks} 堂、${data.all.qs} 題。${data.lack.done ? `另外 ${data.lack.done} 堂內容太短，出不到 ${v.least} 題，可以自己加。` : ""}`}
              </Text>
            </Card>
            <Least key={v.least} least={v.least} on={v.makes} change={change} done={reload} />
            <Field kind="search" placeholder="找講師、題目" value={q} onChange={setQ} />
            {data.found?.length ? (
              <Section title={`題目裡有「${late}」`} look="plain">
                <Card gap={0}>
                  {data.found.map((x, i) => (
                    <ListRow key={x.id} line={i < data.found!.length - 1} title={x.q} subtitle={x.name} href={`${personAt(x.person)}&q=${encodeURIComponent(late)}`} />
                  ))}
                </Card>
              </Section>
            ) : null}
            {people.length ? (
              <Section title="講師" look="plain">
                <Card gap={0}>
                  {people.map((x, i) => (
                    <ListRow
                      key={x.id} line={i < people.length - 1} title={x.name} subtitle={`${x.talks} 堂・${x.qs} 題`} href={personAt(x.id)}
                      leading={<Avatar name={x.name} src={x.avatar} size={40} />} right={x.lack ? <Pill tone="warning" label={`還差 ${x.lack} 堂`} /> : <Pill tone="success" label="出夠了" />}
                    />
                  ))}
                </Card>
              </Section>
            ) : data.found?.length ? null : (
              <EmptyState icon="chatbubbles-outline" title={late ? `找不到「${late}」` : "還沒有可以出題的課"} body={late ? undefined : "課程要有逐字稿，講師的獎銜也要到「安全把關」設的那一級。"} />
            )}
          </>
        )
      }
    </AskScreen>
  );
}
/** 每一堂至少幾題：先看改了要多花多少，按儲存才生效。 */
function Least({ least, on, change, done }: { least: number; on: boolean; change: Change; done: () => unknown }) {
  const { sp } = useTheme();
  const [n, setN] = useState(least);
  const late = useLate(String(n));
  const other = n !== least;
  const { data } = useApi<AskQHome>(other ? withQuery(QS_AT, { least: late }) : null, { fresh: 0 });
  return (
    <Card gap={10}>
      <Stepper label="每一堂至少幾題" hint="內容比較短的課，AI 試過還是不夠就停，不會硬湊" value={n} min={ASK_LEAST[0]} max={ASK_LEAST[1]} unit="題" onChange={setN} />
      {other ? (
        <View style={{ gap: sp(8) }}>
          <Text bold>{!data || late !== String(n) ? "算一下要多少…" : data.lack.talks ? `改成 ${n} 題：${bill(data)}${on ? "，儲存就會開始出" : ""}` : `改成 ${n} 題：每一堂都夠了，不用再出`}</Text>
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            <Button size="small" variant="secondary" label="不改了" onPress={() => setN(least)} />
            <Button size="small" label="儲存" disabled={!data || late !== String(n)} onPress={() => void change({ least: n }).then(() => done())} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}
