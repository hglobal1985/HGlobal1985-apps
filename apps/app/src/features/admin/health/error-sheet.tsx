/** 一種錯誤的內容：在哪裡、哪支手機、給 Claude 看的那一段可以一鍵複製。 */
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, copyText, Text, useSheetDismiss } from "@kit/ui";
import type { SiteError } from "@shared/ops.ts";
import { agoText } from "@shared/time.ts";
import { mark } from "./errors.tsx";

export default function ErrorSheet({ e, onClose }: { e: SiteError; onClose: () => void }) {
  return (
    <BottomSheet title="這個錯誤" subtitle={`七天 ${e.n} 次、今天 ${e.today} 次`} onClose={onClose}>
      <Body e={e} />
    </BottomSheet>
  );
}
function Body({ e }: { e: SiteError }) {
  const { c, sp } = useTheme();
  const close = useSheetDismiss();
  const lines: [string, string][] = [["在哪裡", e.src], ["哪支手機", e.device], ["最近是誰遇到", e.who], ["第一次", agoText(e.firstAt)], ["最近一次", agoText(e.lastAt)]];
  const text = [e.message, `在 ${e.src}`, e.device, `七天 ${e.n} 次，最近 ${e.lastAt}`, e.detail].filter(Boolean).join("\n");
  return (
    <>
      <Text bold>{e.message}</Text>
      {lines
        .filter(([, v]) => v)
        .map(([k, v]) => (
          <View key={k} style={{ flexDirection: "row", gap: sp(12) }}>
            <Text variant="callout" tone="muted" style={{ width: 100 }}>
              {k}
            </Text>
            <Text variant="callout" style={{ flex: 1 }}>
              {v}
            </Text>
          </View>
        ))}
      {e.detail ? (
        <Text variant="tiny" tone="muted" selectable style={{ backgroundColor: c.surfaceMuted, borderRadius: 12, padding: sp(12) }}>
          {e.detail}
        </Text>
      ) : null}
      <Button fullWidth variant="secondary" icon="copy-outline" label="複製，貼給 Claude 修" onPress={() => void copyText(text, "已複製，貼到 Claude 就好")} />
      <Button
        fullWidth
        icon="checkmark"
        label={e.done ? "還沒處理好，放回去" : "處理過了"}
        onPress={() => {
          void mark(e.sig, !e.done);
          close();
        }}
      />
    </>
  );
}
