/** 文件封面和文字：系統在背景做到哪裡、哪幾份沒做成；要不要請 AI 讀插圖上的字。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, put, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, ErrorView, flashText, FormBlock, ListRow, Section, SkeletonRows, SwitchRow, Text } from "@kit/ui";
import type { DocBoard, DocCount } from "@shared/docs.ts";
import { Cols } from "../setting/cols.tsx";
import { SettingPage } from "../setting/page.tsx";
import { Meters } from "../parts/meters.tsx";

const PATH = "/admin/previews";
export default function Previews() {
  return (
    <SettingPage<{ pics: boolean }> code="previews">
      {(v, set) => (
        <Cols
          left={<Board />}
          right={
            <FormBlock title="插圖上的字">
              <SwitchRow label="請 AI 讀插圖上的字" sub="簡報裡的圖、掃描的文件也搜尋得到。用每天的免費額度，用完就等明天。" value={v.pics} onChange={(pics) => set({ pics })} />
            </FormBlock>
          }
        />
      )}
    </SettingPage>
  );
}
const LINES: { key: "cover" | "text" | "pics"; label: string; unit: string }[] = [
  { key: "cover", label: "封面（文件第一頁）", unit: "份" },
  { key: "text", label: "每一頁的字", unit: "份" },
  { key: "pics", label: "插圖上的字", unit: "張" },
];
const waits = (n: DocCount, unit: string): string => [n.queued ? `排隊 ${n.queued} ${unit}` : "", n.failed ? `沒做成 ${n.failed} ${unit}` : ""].filter(Boolean).join("，") || "都做好了";

function Board() {
  const { sp } = useTheme();
  const { data: d, fail, loading, reload } = useApi<DocBoard>(PATH);
  const left = d ? d.cover.queued + d.text.queued + d.pics.queued : 0;
  useApi<DocBoard>(left && !d?.held.only ? PATH : null, { poll: 20 });
  const [busy, setBusy] = useState("");
  if (loading && !d) return <SkeletonRows count={4} />;
  if (!d) return <ErrorView compact fail={fail!} onRetry={reload} />;
  const act = async (what: "run" | "again", hash?: string) => {
    setBusy(hash ?? what);
    try {
      put(PATH, await api<DocBoard>("POST", `${PATH}/${what}`, hash ? { hash } : {}));
      flashText(what === "run" ? "開始做了，幾分鐘後看得到" : "再試一次，幾分鐘後看得到", "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
  };
  return (
    <>
      <Card gap={sp(12)}>
        <Meters
          max={1}
          list={LINES.map(({ key, label, unit }) => {
            const n = d[key];
            const all = n.done + n.queued + n.failed;
            return { key, label, v: all ? n.done / all : 0, say: `${n.done}／${all} ${unit}`, sub: all ? waits(n, unit) : "還沒有" };
          })}
        />
        <Text variant="callout" tone="muted">
          檔案一傳上來，系統就會自己做，不用按。{left && !d.held.only ? "趕時間可以按下面這一顆。" : ""}
        </Text>
        {d.held.n ? (
          <Text variant="callout" bold>
            {`有 ${d.held.n} 份先等著：${d.held.why}。`}
          </Text>
        ) : null}
        {left ? <Button fullWidth variant="secondary" icon="ph-play-fill" label="現在就做" why={d.held.only ? "剩下的都在等開關打開" : undefined} loading={busy === "run"} onPress={() => void act("run")} /> : null}
        {d.held.n ? <Button fullWidth variant="ghost" label="到「雲端花費」看開關" href="/admin/cost" /> : null}
      </Card>
      {d.bad.length ? (
        <Section title="沒做成的" icon="ph-warning-circle-fill" count={d.bad.length}>
          <View>
            {d.bad.map((x) => (
              <ListRow
                key={x.hash}
                title={x.name}
                subtitle={`${x.what.map((w) => (w === "cover" ? "封面" : "每一頁的字")).join("、")}：${x.why || "試了兩次都沒有成功"}`}
                href={x.path || undefined}
                action={<Button size="small" variant="secondary" label="再試一次" loading={busy === x.hash} onPress={() => void act("again", x.hash)} />}
              />
            ))}
          </View>
          <Button fullWidth variant="ghost" icon="refresh" label="全部再試一次" loading={busy === "again"} onPress={() => void act("again")} />
        </Section>
      ) : null}
    </>
  );
}
