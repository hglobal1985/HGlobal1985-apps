/** 自動做的事：沒做成的在最上面，一鍵重試；全部的時間表收在下面。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Fold, ListRow, Section, Text, undoBar, type UndoInfo } from "@kit/ui";
import type { CronState, JobState } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { Lamp } from "../parts/lamp.tsx";
import { HEALTH } from "./part.ts";

const again = () => refresh(HEALTH);
export function Work({ crons, jobs }: { crons: CronState[]; jobs: JobState[] }) {
  const bad = crons.filter((c) => c.state === "bad");
  const busy = jobs.filter((j) => j.fail || j.run || j.wait);
  return (
    <Section title="自動做的事" look="plain">
      {bad.length || busy.length ? null : (
        <Card>
          <Text variant="callout" tone="muted">
            都做完了，現在沒有在排隊的工作。
          </Text>
        </Card>
      )}
      {bad.length ? (
        <Card gap={0}>
          {bad.map((c, i) => (
            <Cron key={c.name} c={c} line={i < bad.length - 1} />
          ))}
        </Card>
      ) : null}
      {busy.map((j) => (
        <JobCard key={j.kind} j={j} />
      ))}
      <Fold title="全部的時間表" count={crons.length} sub="網站每天自己會做的事">
        {crons.map((c, i) => (
          <Cron key={c.name} c={c} line={i < crons.length - 1} />
        ))}
      </Fold>
    </Section>
  );
}
function Cron({ c, line }: { c: CronState; line: boolean }) {
  const [busy, setBusy] = useState(false);
  const now = async () => {
    setBusy(true);
    try {
      await api("POST", `${HEALTH}/crons/${c.name}`);
      flashText("開始做了，等一下再看");
      setTimeout(() => void again(), 4000);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  return (
    <ListRow
      dense
      line={line}
      leading={<Lamp state={c.state} />}
      title={c.label}
      subtitle={[c.every, c.lastOk ? `上次 ${agoText(c.lastOk)}` : ""].filter(Boolean).join("・")}
      note={c.note || undefined}
      right={<Button size="small" variant="ghost" loading={busy} label="現在做" onPress={() => void now()} />}
    />
  );
}
function JobCard({ j }: { j: JobState }) {
  const { sp } = useTheme();
  const [busy, setBusy] = useState("");
  const say = [j.run && `${j.run} 件正在做`, j.wait && `${j.wait} 件在排隊`, j.fail && `${j.fail} 件失敗`].filter(Boolean).join("、");
  const fix = async (what: "again" | "drop") => {
    setBusy(what);
    try {
      const r = await api<{ n: number; undo?: UndoInfo }>("POST", `${HEALTH}/jobs/${j.kind}`, { do: what });
      await again();
      if (r.undo) undoBar(r.undo, again);
      else flashText(`${r.n} 件重新排隊，一分鐘內會開始做`);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy("");
  };
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Lamp state={j.fail ? "bad" : "ok"} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold>{j.label}</Text>
          <Text variant="caption" tone={j.fail ? "danger" : "muted"}>
            {say}
            {j.since && (j.run || j.wait) ? `・最早的 ${agoText(j.since)}排的` : ""}
          </Text>
        </View>
      </View>
      {j.fail ? (
        <>
          {j.note ? (
            <Text variant="caption" tone="muted" lines={3}>
              原因：{j.note}
            </Text>
          ) : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(10) }}>
            <Button size="small" variant="secondary" loading={busy === "drop"} label="不用做了" onPress={() => void fix("drop")} />
            <Button size="small" icon="refresh" loading={busy === "again"} label="全部再試一次" onPress={() => void fix("again")} />
          </View>
        </>
      ) : null}
    </Card>
  );
}
