/** 一筆紀錄：誰、什麼時候、改了什麼（從什麼變成什麼）。十分鐘內做的、或還沒有人再改過的可以退回。 */
import { useState } from "react";
import { View } from "react-native";
import { errorText, api } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, flashText, Press, Text } from "@kit/ui";
import type { Change } from "@shared/id-api.ts";
import { whenText } from "@shared/time.ts";
import { freshId } from "../data.ts";
import { backSay, whoSay } from "./say.ts";

export function ChangeRow({ x, who = true, line = true }: { x: Change; /** 寫出改到的是哪幾位。 */ who?: boolean; line?: boolean }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const back = async () => {
    setBusy(true);
    try {
      flashText(backSay(await api<{ back: number; kept: number }>("POST", "/id/changes/undo", { batch: x.batch })));
      freshId();
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(false);
  };
  const steps = all ? x.steps : x.steps.slice(0, 3);
  return (
    <View style={{ gap: sp(4), paddingVertical: sp(10), borderBottomWidth: line ? 1 : 0, borderBottomColor: c.border }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text bold tone={x.undone ? "muted" : "default"}>
            {x.label}
            {x.undone ? "（已經退回）" : ""}
          </Text>
          <Text variant="caption" tone="muted">
            {[whenText(x.at), x.by ? x.by.name : "系統自動", who ? whoSay(x) : "", x.app].filter(Boolean).join("・")}
          </Text>
        </View>
        {x.canUndo && !x.undone ? <Button size="small" variant="ghost" label="退回" loading={busy} onPress={() => void back()} /> : null}
      </View>
      {steps.map((s, i) => (
        <Text key={i} variant="callout" tone="muted" lines={all ? undefined : 2}>
          {s.field}：{s.from ?? "（空的）"} → {s.to ?? "（空的）"}
        </Text>
      ))}
      {!all && x.steps.length > 3 ? (
        <Press label="看全部" onPress={() => setAll(true)}>
          <Text variant="callout" bold tone="accent">
            還有 {x.steps.length - 3 + x.more} 項
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
