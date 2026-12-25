/** 打時間的格子：「1:02:03」「12:05」「725」都看得懂；旁邊可以一秒一秒調。 */
import { useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { Field, IconButton } from "@kit/ui";
import { clock } from "@shared/time.ts";

/** 打的字換成秒數；看不懂回 null。 */
export function readClock(text: string): number | null {
  const parts = text.trim().replace(/[：．.]/g, ":").split(":");
  if (!text.trim() || parts.length > 3 || parts.some((p) => !/^\d{1,5}$/.test(p.trim()))) return null;
  return parts.reduce((n, p) => n * 60 + Number(p), 0);
}
export function TimeField({ label, value, max, onChange, disabled, blank = "" }: { label: string; value: number | null; max: number; onChange: (sec: number) => void; disabled?: boolean; /** 沒有指定時顯示的字。 */ blank?: string }) {
  const { sp } = useTheme();
  const [text, setText] = useState<string | null>(null);
  const top = max || 86_400;
  const put = (n: number) => onChange(Math.min(top, Math.max(0, Math.round(n))));
  const done = () => {
    const n = text === null ? null : readClock(text);
    setText(null);
    if (n !== null) put(n);
  };
  return (
    <View style={{ flex: 1, gap: sp(4) }}>
      <Field label={label} value={text ?? (value === null ? "" : clock(value))} placeholder={blank} onChange={setText} onEnter={done} onBlur={done} disabled={disabled} />
      <View style={{ flexDirection: "row", justifyContent: "center", gap: sp(6) }}>
        <IconButton look="soft" icon="ph-minus-bold" size={16} label={`${label}早一秒`} disabled={disabled} onPress={() => put((value ?? max) - 1)} />
        <IconButton look="soft" icon="ph-plus-bold" size={16} label={`${label}晚一秒`} disabled={disabled} onPress={() => put((value ?? 0) + 1)} />
      </View>
    </View>
  );
}
