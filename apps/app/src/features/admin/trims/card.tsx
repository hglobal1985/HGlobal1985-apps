/** 一支影片：開頭、結尾各切在哪裡，切掉的話是灰的、留下的話是黑的，一看就知道切得對不對。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Button, Card, Icon, Press, Text } from "@kit/ui";
import { clock } from "@shared/time.ts";
import type { TrimRow, TrimSide } from "@shared/trims.ts";
import { cutOf, cutText, WORD } from "./cut.ts";
import { keep, save } from "./part.ts";

export function TrimCard({ r, onAdjust }: { r: TrimRow; onAdjust: () => void }) {
  const { c, sp, big } = useTheme();
  const [busy, setBusy] = useState<"" | "keep" | "save">("");
  const go = async (what: "keep" | "save") => {
    setBusy(what);
    await (what === "keep" ? keep(r) : save(r, r));
    setBusy("");
  };
  const wait = r.state === "draft" || r.state === "ask";
  return (
    <Card gap={12}>
      <Press squeeze="row" href={r.path} label={`${r.title}，打開影片頁`} style={{ flexDirection: "row", alignItems: "center", gap: sp(10) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="callout" bold lines={2}>
            {r.title}
          </Text>
          <Text variant="caption" tone="muted">
            {`全長 ${clock(r.long)}${r.to - r.from < r.long ? `，切完剩 ${clock(r.to - r.from)}` : ""}`}
          </Text>
        </View>
        <Icon name="ph-caret-right-bold" size={16} color={c.textMuted} />
      </Press>
      <Side r={r} side="start" />
      <Side r={r} side="end" />
      <View style={{ flexDirection: big ? "column-reverse" : "row", gap: sp(8) }}>
        {wait || r.state === "done" ? (
          <View style={big ? undefined : { flex: 1 }}>
            <Button fullWidth variant="ghost" label={wait ? "不切" : "放回整支"} loading={busy === "keep"} disabled={!!busy} onPress={() => void go("keep")} />
          </View>
        ) : null}
        <View style={big ? undefined : { flex: 1 }}>
          <Button fullWidth variant={r.state === "ask" ? "primary" : "secondary"} label={r.state === "ask" ? "去聽" : "調整"} disabled={!!busy} onPress={onAdjust} />
        </View>
        {r.state === "draft" ? (
          <View style={big ? undefined : { flex: 1 }}>
            <Button fullWidth label="發布" loading={busy === "save"} disabled={!!busy} onPress={() => void go("save")} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

function Side({ r, side }: { r: TrimRow; side: TrimSide }) {
  const { c, sp } = useTheme();
  const x = r[side];
  const at = cutOf(side, r, r.long);
  const open = r.state === "draft" || r.state === "ask";
  /** 沒把握：切點沒有帶進去，只告訴他 AI 猜哪裡。 */
  const guess = open && at === null && x.found !== "found" ? x.at : null;
  const ask = open && x.found !== "found";
  const line = ([sec, text]: [number, string], off: boolean) => (
    <Text key={`${sec}${text}`} variant="callout" tone={off ? "muted" : "default"} lines={2} style={off ? { opacity: 0.75 } : undefined}>
      {text}
    </Text>
  );
  const off = x.said.off.map((l) => line(l, at !== null || guess !== null));
  const on = x.said.on.map((l) => line(l, false));
  const gone = at === null ? 0 : side === "start" ? at : r.long - at;
  const mark = (
    <View key="cut" style={{ flexDirection: "row", alignItems: "center", gap: sp(6), marginVertical: sp(2) }}>
      <Icon name={at !== null ? "ph-scissors" : ask ? "ph-headphones" : "ph-check-bold"} size={16} color={ask ? c.warning : at !== null ? c.accentText : c.textMuted} />
      <Text variant="callout" bold tone={ask ? "warning" : at !== null ? "accent" : "muted"} style={{ flexShrink: 1 }}>
        {ask ? `${WORD[side]}請你聽${guess === null ? "" : `，AI 猜 ${clock(guess)}`}` : `${cutText(side, at)}${gone ? `（切掉 ${clock(gone)}）` : ""}`}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
    </View>
  );
  return (
    <View style={{ gap: sp(2) }}>
      {side === "start" ? [...off, mark, ...on] : [...on, mark, ...off]}
      {x.why && (ask || at !== null) ? (
        <Text variant="caption" tone="muted" lines={3}>
          {`AI：${x.why}`}
        </Text>
      ) : null}
    </View>
  );
}
