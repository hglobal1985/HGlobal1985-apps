/** 選影片的某一格當封面：拖滑桿、一秒一秒調，看到的就是那一格。 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Slider, Text, useSheetDismiss } from "@kit/ui";
import type { MediaInfo } from "@shared/studio.ts";
import { clock } from "@shared/time.ts";
import { Peek, type PeekHandle } from "./peek";

type Props = { media: MediaInfo; at: number; from: number; to: number; onPick: (sec: number) => void; onClose: () => void };
export function FramePicker(p: Props) {
  return (
    <BottomSheet title="選哪一格當封面" closeLabel={false} onClose={p.onClose}>
      <Body {...p} />
    </BottomSheet>
  );
}
function Body({ media, at, from, to, onPick }: Props) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const box = useRef<PeekHandle>(null);
  const wait = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [sec, setSec] = useState(at);
  const [long, setLong] = useState(Math.max(to, from + 1));
  const go = (n: number, soon = false) => {
    const v = Math.min(long, Math.max(from, Math.round(n)));
    setSec(v);
    clearTimeout(wait.current);
    // 還在拖的時候不要每動一點就叫影片跳一次。
    if (soon) wait.current = setTimeout(() => box.current?.seek(v), 160);
    else box.current?.seek(v);
  };
  return (
    <View style={{ gap: sp(12) }}>
      <Peek ref={box} still media={media} at={at} onLong={(n) => to <= from && setLong(n)} />
      <Text variant="title" center>
        {clock(sec)}
      </Text>
      <Slider label="影片的第幾秒" valueText={clock(sec)} value={(sec - from) / Math.max(1, long - from)} onDrag={(v) => go(from + v * (long - from), true)} onChange={(v) => go(from + v * (long - from))} />
      <View style={{ flexDirection: "row", gap: sp(8) }}>
        {[-10, -1, 1, 10].map((n) => (
          <View key={n} style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" label={`${n > 0 ? "＋" : "−"}${Math.abs(n)} 秒`} onPress={() => go(sec + n)} />
          </View>
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.6 }}>
          <Button fullWidth label="用這一格" onPress={() => close(() => onPick(sec))} />
        </View>
      </View>
    </View>
  );
}
