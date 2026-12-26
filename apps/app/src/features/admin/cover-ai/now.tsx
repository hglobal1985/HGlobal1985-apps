/** 現在做到哪、總開關、馬上挑、把以前沒挑過的也挑一挑、全部重挑。會花額度的先寫清楚幾支、多少錢。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, confirmAsk, confirmDanger, flashText, Icon, ProgressBar, Skeleton, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import type { CoverAiBoard, CoverAll } from "@shared/cover-ai.ts";
import { whenText } from "@shared/time.ts";
import { BASE } from "./part.ts";

const SET = "/admin/settings/cover-ai";
export function Now({ b, on, onDone }: { b: CoverAiBoard | undefined; on: boolean; onDone: () => unknown }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState("");
  const run = async (key: string, job: () => Promise<string>) => {
    setBusy(key);
    try {
      flashText(await job(), "good");
      void onDone();
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy("");
    }
  };
  const sw = async (next: boolean) => {
    const again = () => void refresh(SET);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", SET, { change: { on: next }, text: next ? "AI 挑封面：打開" : "AI 挑封面：關掉" });
      again();
      undoBar(undo, again);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  if (!b) return <Skeleton height={220} />;
  const l = b.lessons;
  const cost = (n: number) => (b.usd ? `由 ${b.by} 看圖，大約 ${moneyText(b.usd * n)}；用 Claude 的額度。` : `由 ${b.by} 看圖，用每天的免費額度，額度用完會隔天接著做。`);
  const all = async (what: CoverAll, n: number) => {
    const rest = what === "rest";
    const title = rest ? `把剩下的 ${n} 支也挑一挑` : `${what === "lessons" ? "課程影片" : "雲端檔案的影片"}全部重挑（${n} 支）`;
    const say = `${cost(n)}${rest ? "自己選過封面的不會動。" : "現在的封面會換成新挑的；自己選過的不會動。"}`;
    if (!(await confirmAsk(title, say, rest ? "開始挑" : "下一步"))) return;
    if (!rest && !(await confirmDanger("確定全部重挑", "舊的候選圖會刪掉，沒辦法復原。", "全部重挑"))) return;
    await run(what, async () => `排進去 ${(await api<{ n: number }>("POST", `${BASE}/all`, { what })).n} 支，每 10 分鐘挑一批`);
  };
  const wait = l.wait + b.files.wait;
  const off = on ? undefined : "先打開上面的開關";
  return (
    <>
      <Card gap={10}>
        <SwitchRow label="AI 挑封面" sub="關掉就全部停下來；已經挑好的不會變" value={on} onChange={(x) => void sw(x)} />
        <Text variant="headline">{`課程影片挑好 ${l.done} 支，一共 ${l.all} 支`}</Text>
        <ProgressBar value={l.all ? l.done / l.all : 0} label="挑好幾成" />
        <Text variant="callout" tone="muted">
          {[wait ? `${wait} 支在排隊` : l.next ? "" : "現在沒有在排隊的", l.next ? `新加的 ${l.next} 支，一小時內會開始自動挑` : "", `今天挑了 ${b.today} 支`, l.fail ? `${l.fail} 支抓不到畫面` : "", `雲端檔案挑好 ${b.files.done} 支`].filter(Boolean).join("・")}
        </Text>
        <Text variant="caption" tone="muted">
          {b.usd ? `由 ${b.by} 看圖，一支大約 ${moneyText(b.usd)}` : `由 ${b.by} 看圖，用每天的免費額度`}
        </Text>
        {b.restUntil ? (
          <View style={{ flexDirection: "row", gap: sp(8), backgroundColor: c.warningSoft, borderRadius: 12, padding: sp(10) }}>
            <Icon name="ph-warning-circle-fill" size={20} color={c.warning} />
            <Text variant="callout" style={{ flex: 1 }}>
              {`YouTube 連續兩支抓不到，先休息到${whenText(b.restUntil)}，之後自動繼續。`}
            </Text>
          </View>
        ) : null}
        {wait ? (
          <View style={{ flexDirection: "row", gap: sp(10) }}>
            <View style={{ flex: 1 }}>
              <Button fullWidth variant="cancel" label="取消排隊" loading={busy === "stop"} onPress={() => void run("stop", async () => `取消了 ${(await api<{ n: number }>("DELETE", `${BASE}/wait`)).n} 支`)} />
            </View>
            <View style={{ flex: 1.4 }}>
              <Button fullWidth label="馬上挑一批" loading={busy === "run"} disabled={!on} why={off} onPress={() => void run("run", async () => (await api("POST", `${BASE}/run`), "開始挑了，約 1～3 分鐘"))} />
            </View>
          </View>
        ) : null}
      </Card>
      <Card gap={10}>
        <Text variant="headline">{l.rest ? `以前的影片還有 ${l.rest} 支沒挑` : l.next ? "以前的影片都挑過了" : "每一支都挑過了"}</Text>
        <Text variant="callout" tone="muted">
          新加的影片會自己挑。以前的影片要按了才會挑，現在用的是開始後 20 秒的畫面。
        </Text>
        {l.rest ? <Button fullWidth icon="ph-sparkle" label={`把剩下的 ${l.rest} 支也挑一挑`} loading={busy === "rest"} disabled={!on} why={off} onPress={() => void all("rest", l.rest)} /> : null}
        {l.done ? <Button fullWidth variant="alertOutline" label="課程影片全部重挑" loading={busy === "lessons"} disabled={!on} why={off} onPress={() => void all("lessons", l.all)} /> : null}
        {b.files.done ? <Button fullWidth variant="alertOutline" label="雲端檔案的影片全部重挑" loading={busy === "files"} disabled={!on} why={off} onPress={() => void all("files", b.files.done + b.files.fail)} /> : null}
      </Card>
    </>
  );
}
