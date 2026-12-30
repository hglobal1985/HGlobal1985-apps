/**
 * 課程設定「誰能看」裡的兩塊（杜杜龍 2026-12-29）：
 *   四種身分：一開始照系列的設定，在這裡改了只改這一門課。打開「公開免登入」，其他三種會一起打開（gate.ts 的 kindSwitch）。存在後台「四種身分看得到什麼」那一份，所以按了馬上生效，不用等發布；只有超級管理員能改。
 *   誰可以下載附件：跟著課程一起發布。
 */
import { useState } from "react";
import { View } from "react-native";
import { api, refresh, useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashFail, Select, SkeletonRows, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { downloadPicks } from "@shared/gate-download.ts";
import { type KindPick, kindSwitch, scopeNoLogin } from "@shared/gate.ts";
import { WATCH_KINDS, WATCH_LABEL } from "@shared/member.ts";
import type { CourseKinds } from "@shared/studio-api.ts";
import { useField } from "./course-form.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { Hint, useOptions } from "./parts.tsx";
import { stale } from "./publish.ts";

const NEW = "這門課還沒發布，會先照系列的設定；發布以後就可以在這裡單獨改。";
export function Kinds() {
  const { sp } = useTheme();
  const desk = useDesk();
  return (
    <View style={{ gap: sp(8) }}>
      <Text variant="callout" bold>
        四種身分
      </Text>
      {desk.fresh ? <Hint>{NEW}</Hint> : <KindSwitches id={desk.id} />}
    </View>
  );
}
function KindSwitches({ id }: { id: string }) {
  const { sp } = useTheme();
  const path = `/studio/courses/${id}/kinds`;
  const { data, fail } = useApi<CourseKinds>(path, { fresh: 0 });
  const scope = useDoc((d) => d.course.scope);
  const [busy, setBusy] = useState(false);
  if (!data) return fail ? <Hint>{fail.message}</Hint> : <SkeletonRows count={3} />;
  const { kinds, can } = data;
  if (!kinds) return <Hint>{NEW}</Hint>;
  const fresh = () => (stale(id), refresh(path));
  const send = async (pick: KindPick) => {
    setBusy(true);
    try {
      const { undo } = await api<CourseKinds & { undo: UndoInfo }>("POST", path, { kinds: pick, ver: data.ver });
      await fresh();
      undoBar(undo, fresh);
    } catch (e) {
      flashFail(e);
      void refresh(path);
    } finally {
      setBusy(false);
    }
  };
  const own = WATCH_KINDS.filter((k) => kinds[k].own);
  return (
    <Card>
      <View>
        {WATCH_KINDS.map((k) => {
          const { on, own: mine, plain } = kinds[k];
          const shut = k === "guest" && !scopeNoLogin(scope);
          return (
            <SwitchRow
              key={k}
              label={WATCH_LABEL[k]}
              sub={mine ? `這門課自己設的（系列是「${plain ? "看得到" : "看不到"}」）` : "照系列的設定"}
              value={on && !shut}
              disabled={busy || !can}
              why={shut ? "下面的「誰可以看」要登入，改成「所有人（免登入）」就可以打開" : undefined}
              onChange={(v) => void send(kindSwitch(kinds, k, v))}
            />
          );
        })}
      </View>
      {can && own.length ? (
        <View style={{ alignItems: "flex-start" }}>
          <Button size="small" variant="secondary" icon="refresh-outline" label="恢復照系列" loading={busy} onPress={() => void send(Object.fromEntries(own.map((k) => [k, "plain"])))} />
        </View>
      ) : null}
      <View style={{ gap: sp(4) }}>
        <Hint>{can ? "一開始照系列的設定。在這裡改了，就只改這一門課，馬上生效。打開「公開免登入」，其他三種會一起打開。" : "只有超級管理員可以改四種身分。"}</Hint>
        <Hint>身分和下面的「誰可以看」都符合，才看得到。</Hint>
      </View>
    </Card>
  );
}

const SITE = "site";
export function Downloads() {
  const desk = useDesk();
  const x = useDoc((d) => d.course);
  const o = useOptions();
  const { why, error } = useField("download");
  const site = `照全站的設定${o ? `（${o.download}）` : ""}`;
  return (
    <>
      <Select
        label="誰可以下載附件"
        value={x.download || SITE}
        options={[{ key: SITE, label: site }, ...downloadPicks(o?.ranks ?? [])]}
        hint={why ?? "看得到這門課的人都可以直接打開來看，這裡只管下載。沒有資格的人還是看得到「下載」，按了會說明原因。"}
        error={error}
        disabled={!!why}
        onChange={(v) => desk.field("download", v === SITE ? "" : v)}
      />
      {x.kind === "list" ? null : <SwitchRow label="報名通過的人也可以下載" sub="不看上面那個條件" value={x.downloadEnrolled} onChange={(v) => desk.field("downloadEnrolled", v)} disabled={!!why} />}
    </>
  );
}
