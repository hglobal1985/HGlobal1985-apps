/** confirm.tsx 排隊的詢問、blocked.ts 的「這樣解決」，畫在這裡。只由 hosts.tsx 載入。 */
import { useRef, useState } from "react";
import { TextInput, View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { BottomSheet, useSheetDismiss } from "./bottom-sheet.tsx";
import { BlockedSheet } from "./blocked-sheet.tsx";
import { Button } from "./button.tsx";
import { asks, type Ask } from "./confirm.tsx";
import { SheetRow } from "./sheet-row.tsx";
import { Text } from "./text.tsx";

export default function DialogHost() {
  const list = asks.use();
  return (
    <>
      {list.map((a) => (
        <Dialog key={a.id} ask={a} />
      ))}
      <BlockedSheet />
    </>
  );
}

function Dialog({ ask }: { ask: Ask }) {
  // 用 ref 不用 state：按下去的同一刻面板就開始關，這時候 state 還是舊的，答案會變成「取消」。
  const picked = useRef<string | null>(null);
  return (
    <BottomSheet title={ask.title} onClose={() => ask.done(picked.current)} closeLabel={ask.pair ? false : ask.cancel}>
      {ask.message ? <Text tone="muted">{ask.message}</Text> : null}
      <Body ask={ask} pick={(key) => void (picked.current = key)} />
    </BottomSheet>
  );
}
function Body({ ask, pick }: { ask: Ask; pick: (key: string) => void }) {
  const { c, fs, sp, sz, look } = useTheme();
  const close = useSheetDismiss();
  const [typed, setTyped] = useState("");
  const choose = (key: string) => {
    pick(key);
    close();
  };
  if (!ask.pair)
    return (
      <View style={{ gap: sp(6) }}>
        {ask.options.map((o) =>
          o.tone && o.tone !== "plain" ? (
            <Button key={o.key} label={o.label} sub={o.sub} icon={o.icon} why={o.why} variant={o.tone === "danger" ? "cancel" : "primary"} onPress={() => choose(o.key)} fullWidth />
          ) : (
            <SheetRow key={o.key} title={o.label} subtitle={o.sub} icon={o.icon} why={o.why} selected={o.selected} onPress={() => choose(o.key)} />
          ),
        )}
      </View>
    );
  const yes = ask.options[0]!;
  const ready = !ask.typeOk || typed.trim().toLowerCase() === "ok";
  return (
    <View style={{ gap: sp(12), paddingBottom: sp(8) }}>
      {ask.typeOk ? (
        <View style={{ gap: sp(6) }}>
          <Text variant="callout">確定要做的話，請在下面打 ok</Text>
          <TextInput
            value={typed}
            onChangeText={setTyped}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            aria-label="打 ok 確認"
            placeholder="ok"
            placeholderTextColor={c.textMuted}
            onSubmitEditing={() => ready && choose(yes.key)}
            style={{ minHeight: sz(50), borderWidth: 2, borderColor: c.danger, borderRadius: look.field.radius, paddingHorizontal: sp(14), fontSize: Math.max(16, fs(18)), color: c.text, backgroundColor: c.surface }}
          />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button label={ask.cancel} variant={yes.tone === "danger" ? "secondary" : "cancel"} onPress={() => close()} fullWidth />
        </View>
        <View style={{ flex: 1 }}>
          <Button label={yes.label} variant={yes.tone === "danger" ? "dangerSolid" : "primary"} disabled={!ready} onPress={() => choose(yes.key)} fullWidth />
        </View>
      </View>
    </View>
  );
}
