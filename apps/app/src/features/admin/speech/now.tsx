/** 現在做到哪、停下來的原因、總開關；今天的額度、付費、校稿花多少；正在轉的那幾支。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Icon, Press, ProgressBar, SwitchRow, Text, undoBar, type UndoInfo } from "@kit/ui";
import { moneyText } from "@shared/ai-models.ts";
import type { SpeechBoard, SpeechRow } from "@shared/speech.ts";
import { whenText } from "@shared/time.ts";
import { again, BASE, hours, start } from "./part.ts";

export function Now({ b, onPay }: { b: SpeechBoard; onPay: () => void }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const n = b.counts;
  const all = Object.values(n).reduce((x, y) => x + y, 0);
  const going = n.queued + n.work + n.wait;
  const sw = async (on: boolean) => {
    try {
      const { undo } = await api<{ undo: UndoInfo }>("PUT", "/admin/settings/speech", { change: { on }, text: on ? "整批轉文字：打開" : "整批轉文字：全部暫停" });
      void again();
      undoBar(undo, again);
    } catch (e) {
      flashText(errorText(e), "bad");
    }
  };
  return (
    <Card gap={10}>
      <Text variant="headline">{`做好 ${n.done} 支，一共 ${all} 支`}</Text>
      <ProgressBar value={all ? n.done / all : 0} label="做好幾成" />
      <Text variant="callout" tone="muted">
        {going ? `還有 ${going} 支在排隊，約 ${hours(b.leftMinutes)}。${b.held ? "" : `照免費額度大約 ${b.days} 天轉完。`}` : n.none ? "現在沒有在排隊的。" : "全部都轉好了。"}
        {n.failed ? `有 ${n.failed} 支沒做成。` : ""}
      </Text>
      {b.held ? (
        <View style={{ flexDirection: "row", gap: sp(8), backgroundColor: c.warningSoft, borderRadius: 12, padding: sp(10) }}>
          <Icon name="ph-warning-circle-fill" size={20} color={c.warning} />
          <Text variant="callout" style={{ flex: 1 }}>
            {b.held}
          </Text>
        </View>
      ) : null}
      <SwitchRow label="整批轉文字" sub={b.on ? "關掉就全部暫停；會員自己的檔案照常轉" : "已經全部暫停，打開就接著轉"} value={b.on} onChange={(on) => void sw(on)} />
      {n.none + n.stopped + n.failed ? (
        <Button
          fullWidth
          variant="secondary"
          icon="play"
          label={`把還沒做的 ${n.none + n.stopped + n.failed} 支全部排進去`}
          loading={busy}
          onPress={() => {
            setBusy(true);
            void start({ all: true }).finally(() => setBusy(false));
          }}
        />
      ) : null}
      {going && !b.paid.open ? <Button fullWidth variant="ghost" label="趕時間：需付費" why={b.paid.why || undefined} onPress={onPay} /> : null}
    </Card>
  );
}
/** 三種額度：免費的、付費的、Claude 校稿的。 */
export function Used({ b }: { b: SpeechBoard }) {
  const { sp } = useTheme();
  const { today: t, paid, polish } = b;
  const cancel = async () => {
    try {
      await api("POST", `${BASE}/cancel`);
      flashText("不再付費了，剩下的用免費額度慢慢轉");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    void again();
  };
  const line = (label: string, say: string, note: string, v: number) => (
    <View key={label} style={{ gap: sp(4) }}>
      <View style={{ flexDirection: "row", alignItems: "baseline", gap: sp(8) }}>
        <Text variant="callout" bold style={{ flex: 1 }}>
          {label}
        </Text>
        <Text variant="callout" bold>
          {say}
        </Text>
      </View>
      <ProgressBar value={v} label={label} />
      <Text variant="caption" tone="muted">
        {note}
      </Text>
    </View>
  );
  return (
    <Card gap={14}>
      {line("今天的免費額度", `還可以轉 ${t.left} 分鐘`, `今天轉了 ${t.minutes} 分鐘，${whenText(t.resetsAt)} 重新算`, t.minutes + t.left ? t.minutes / (t.minutes + t.left) : 0)}
      {line("這個月付費", moneyText(paid.usd), paid.why ? "現在關著，不會多花錢" : `每月上限 US$${paid.cap}，要先看金額、按同意才會花`, paid.cap ? paid.usd / paid.cap : 0)}
      {paid.open ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="callout">{`正在付費轉 ${paid.open.files} 支：最多 ${moneyText(paid.open.usd)}，已經用 US$${paid.open.usedUsd.toFixed(2)}，到 ${whenText(paid.open.until)} 為止`}</Text>
          <Button fullWidth size="small" variant="secondary" label="不付了，改用免費額度" onPress={() => void cancel()} />
        </View>
      ) : null}
      {line("Claude 校稿（這個月）", moneyText(polish.usd), [polish.left ? `還有 ${polish.left} 分鐘沒校` : "都校過了", polish.why, `每月上限 US$${polish.cap}`].filter(Boolean).join("；"), polish.cap ? polish.usd / polish.cap : 0)}
    </Card>
  );
}
export function Running({ list, onOpen }: { list: SpeechRow[]; onOpen: (r: SpeechRow) => void }) {
  const { sp } = useTheme();
  return (
    <Card gap={4}>
      <Text variant="callout" bold>
        正在轉的
      </Text>
      {list.map((r) => (
        <Press key={r.src} squeeze="row" onPress={() => onOpen(r)} label={r.title} style={{ paddingVertical: sp(8), gap: sp(4) }}>
          <View style={{ flexDirection: "row", gap: sp(8) }}>
            <Text variant="callout" lines={1} style={{ flex: 1 }}>
              {r.title}
            </Text>
            <Text variant="callout" tone="muted">{`${r.ready}／${r.total} 分鐘`}</Text>
          </View>
          <ProgressBar value={r.total ? r.ready / r.total : 0} height={5} label={`${r.title} 轉好幾成`} />
          {r.note ? (
            <Text variant="caption" tone="muted" lines={1}>
              {r.note}
            </Text>
          ) : null}
        </Press>
      ))}
    </Card>
  );
}
