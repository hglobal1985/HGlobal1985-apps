/** 上線後的六件大事：要做、先不要；要做的給他一句話，貼給 AI 就會開始。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, copyText, flashText, Icon, type IconName, Pill, Section, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type AfterPage, BIG, BIG_SAY, type BigState } from "@shared/after.ts";
import { AFTER } from "./part.ts";

const TONE = { wait: "muted", want: "accent", no: "muted", done: "success" } as const;
export function Big({ p }: { p: AfterPage }) {
  const { sp } = useTheme();
  const left = BIG.filter((b) => (p.big[b.key]?.state ?? "wait") === "wait").length;
  return (
    <Section title="上線後的六件大事" look="plain" count={left || null}>
      <View style={{ gap: sp(10) }}>
        {BIG.map((b) => (
          <One key={b.key} b={b} state={p.big[b.key]?.state ?? "wait"} />
        ))}
      </View>
    </Section>
  );
}
function One({ b, state }: { b: (typeof BIG)[number]; state: BigState }) {
  const { c, sp } = useTheme();
  const [busy, setBusy] = useState<BigState | null>(null);
  const answer = async (to: BigState) => {
    setBusy(to);
    try {
      const { undo } = await api<{ undo: UndoInfo }>("POST", `${AFTER}/big`, { key: b.key, state: to });
      await refresh(AFTER);
      undoBar(undo, () => void refresh(AFTER));
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    setBusy(null);
  };
  const button = (to: BigState, label: string, variant: "primary" | "secondary" | "ghost") => (
    <View style={{ flex: 1 }}>
      <Button fullWidth variant={variant} label={label} loading={busy === to} disabled={!!busy} onPress={() => void answer(to)} />
    </View>
  );
  return (
    <Card gap={sp(8)}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <Icon name={b.icon as IconName} size={26} color={state === "no" ? c.textMuted : c.accent} />
        <Text variant="headline" style={{ flex: 1 }}>
          {b.title}
        </Text>
        <Pill label={BIG_SAY[state]} tone={TONE[state]} />
      </View>
      <Text variant="callout" tone="muted">
        {b.why}
      </Text>
      {state === "want" ? (
        <View style={{ backgroundColor: c.accentSoft, borderRadius: 14, padding: sp(12), gap: sp(4) }}>
          <Text variant="caption" tone="muted">
            把這一句貼給 AI，就會開始
          </Text>
          <Text bold tone="accent">
            {b.say}
          </Text>
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {state === "wait" ? (
          <>
            {button("no", "先不要", "secondary")}
            {button("want", "要做", "primary")}
          </>
        ) : state === "want" ? (
          <>
            {button("done", "做好了", "secondary")}
            <View style={{ flex: 1 }}>
              <Button fullWidth label="複製這一句" onPress={() => void copyText(b.say)} />
            </View>
          </>
        ) : (
          button("wait", "改回還沒決定", "ghost")
        )}
      </View>
    </Card>
  );
}
