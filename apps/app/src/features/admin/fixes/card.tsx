/** 一筆改錯字：原本和改成的上下放，不一樣的字標出來；找到的專有名詞可以挑要不要放進詞庫。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, Check, Icon, Pill, Press, Text } from "@kit/ui";
import { speechDiff, type SpeechFixRow, WORD_KIND } from "@shared/speech.ts";
import { agoText, clock } from "@shared/time.ts";
import { atSec, decide, look, termKey } from "./part.ts";

const SAY = { wait: "", yes: "採用了", no: "沒有採用", auto: "改了馬上生效" } as const;
export function FixCard({ r, onChange }: { r: SpeechFixRow; onChange: () => void }) {
  const { c, sp } = useTheme();
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const wait = r.state === "wait";
  const [head, was, now, tail] = speechDiff(r.before, r.after);
  const go = async (ok: boolean) => {
    setBusy(true);
    if (!(await decide(r.id, ok ? { ok, ...(r.ai === "done" ? { terms: r.terms.filter((t) => !off.has(termKey(t))) } : {}) } : { ok }))) setBusy(false);
  };
  const line = (label: string, mid: string, bg: string, cut: boolean) => (
    <View style={{ gap: sp(2) }}>
      <Text variant="caption" bold tone="muted">
        {label}
      </Text>
      <Text>
        {head}
        {mid ? <Text bold style={{ backgroundColor: bg, textDecorationLine: cut ? "line-through" : "none" }}>{mid}</Text> : null}
        {tail}
        {!head && !mid && !tail ? <Text tone="muted">（整段拿掉）</Text> : null}
      </Text>
    </View>
  );
  return (
    <Card gap={10}>
      <Press squeeze="row" href={r.path ? atSec(r.path, r.sec) : undefined} disabled={!r.path} label={`${r.title}，從 ${clock(r.sec)} 開始聽`} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {r.title}
          </Text>
          <Text variant="caption" tone="muted">
            {[r.who, agoText(r.at)].filter(Boolean).join("・")}
          </Text>
        </View>
        {r.path ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
            <Icon name="ph-play-fill" size={16} color={c.accentText} />
            <Text variant="callout" bold tone="accent">
              {`聽 ${clock(r.sec)}`}
            </Text>
          </View>
        ) : null}
      </Press>
      {line("原本", was, c.dangerSoft, true)}
      {line("改成", now, c.successSoft, false)}
      {wait && r.ai === "wait" ? (
        <Text variant="callout" tone="muted">
          AI 正在看裡面有沒有專有名詞，先採用也可以，看完會自己放進詞庫。
        </Text>
      ) : null}
      {wait && r.ai === "fail" ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
          <Text variant="callout" tone="muted" style={{ flex: 1 }}>
            AI 沒有看成功，不知道有沒有專有名詞。
          </Text>
          <Button size="small" variant="secondary" label="再看一次" onPress={() => void look(r.id)} />
        </View>
      ) : null}
      {wait && r.terms.length ? (
        <View style={{ gap: sp(2) }}>
          <Text variant="caption" bold tone="muted">
            採用後放進詞庫，別的影片也一起換
          </Text>
          {r.terms.map((t) => (
            <Check
              key={termKey(t)}
              label={`${t.wrong} → ${t.right}`}
              sub={WORD_KIND[t.kind]}
              value={!off.has(termKey(t))}
              onChange={(on) => setOff((old) => new Set(on ? [...old].filter((x) => x !== termKey(t)) : [...old, termKey(t)]))}
            />
          ))}
        </View>
      ) : null}
      {wait ? (
        <View style={{ flexDirection: "row", gap: sp(8) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth variant="ghost" label="不採用" disabled={busy} onPress={() => void go(false)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth variant="secondary" label="改一下" disabled={busy} onPress={onChange} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth label="採用" loading={busy} onPress={() => void go(true)} />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(6) }}>
          <Pill label={SAY[r.state]} tone={r.state === "no" ? "muted" : "success"} />
          {r.added.map((t) => (
            <Pill key={termKey(t)} label={`詞庫多了「${t.wrong}→${t.right}」`} tone="accent" />
          ))}
        </View>
      )}
    </Card>
  );
}
