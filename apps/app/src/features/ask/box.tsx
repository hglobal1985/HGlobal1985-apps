/** 問 AI 的輸入框。card＝大框（送出在裡面右下角）、line＝面板最下面那一條。不能問的時候變灰色，寫原因。 */
import { useState } from "react";
import { View } from "react-native";
import { loginSay, useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, Button, Spinner, Text } from "@kit/ui";
import { GrowInput } from "@kit/ui/grow-input.tsx";
import { ASK_MAX, type AskBoard } from "@shared/asks.ts";
import { type AskAt, askPath, typeAsk, useDesk } from "./store.ts";

/** 今天還可以問幾題；不限的、暫時不知道的不寫。 */
const leftText = (b: AskBoard): string => (b.left.max === null || b.left.unsure || b.left.left === null ? "" : `今天還可以問 ${b.left.left} 題`);
/** 輸入框下面那一句：還可以問幾題，或現在為什麼不能問。 */
export const underBox = (b: AskBoard): string => (b.open ? leftText(b) : loginSay(b.why));
type BoxProps = { at: AskAt; board: AskBoard; look: "card" | "line"; placeholder: string; onSend: (question: string) => void };
export function AskBox({ at, board, look, placeholder, onSend }: BoxProps) {
  const { c, sp, big } = useTheme();
  const { state } = useSession();
  const path = askPath(at);
  const { text, going } = useDesk(path);
  const [on, setOn] = useState(false);
  const guest = state === "guest" && !board.open;
  const long = text.length > ASK_MAX;
  const send = () => (guest ? askLogin("登入以後就可以問", "每天都可以問 AI，回答會附上原本是哪一段說的。") : onSend(text.trim()));
  const button = (
    <Button
      label="送出"
      fullWidth={look === "line" ? false : undefined}
      disabled={!guest && (!board.open || !text.trim() || long || !!going)}
      onPress={send}
    />
  );
  const input = (
    <GrowInput
      value={text}
      onChangeText={(v) => typeAsk(path, v)}
      onFocus={() => setOn(true)}
      onBlur={() => setOn(false)}
      editable={board.open && !going}
      placeholder={going ? "AI 正在回答上一題…" : placeholder}
      aria-label={placeholder}
      size={17}
      rows={look === "card" ? 6 : 4}
      minHeight={look === "card" ? (big ? 60 : 76) : 48}
      pad={sp(14)}
    />
  );
  const frame = { borderRadius: 14, borderWidth: on ? 2 : 1, margin: on ? 0 : 1, borderColor: long ? c.danger : on ? c.accent : c.border, backgroundColor: board.open ? c.surface : c.surfaceMuted } as const;
  if (look === "line")
    return (
      <View style={{ flexDirection: "row", alignItems: "flex-end", gap: sp(8) }}>
        <View style={[frame, { flex: 1, minWidth: 0, flexDirection: "row" }]}>{input}</View>
        {button}
      </View>
    );
  return (
    <View style={frame}>
      <View style={{ flexDirection: "row" }}>{input}</View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: sp(10), padding: sp(8), paddingTop: 0 }}>
        {long || text.length > ASK_MAX * 0.8 ? (
          <Text variant="caption" tone={long ? "danger" : "muted"} style={{ flex: 1, paddingLeft: sp(6) }}>
            {text.length}/{ASK_MAX}
          </Text>
        ) : null}
        {going ? <Spinner size={22} color={c.accent} /> : null}
        {button}
      </View>
    </View>
  );
}
