/** 錄音面板：一打開就開始錄，看得到時間和聲音大小；按「好了」就當作一個聲音檔收進來。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { errorText } from "@kit/data";
import { useQuiet } from "@kit/feel";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, ErrorLine, flashText, Icon, type Picked, Text, useSheetDismiss } from "@kit/ui";
import { clock } from "@shared/time.ts";
import { startRecord } from "./record";
import type { Recording } from "./record-types.ts";

/** 一次最多錄三小時。 */
const MAX = 3 * 3600;
export function Recorder({ onDone, onClose }: { onDone: (p: Picked) => void; onClose: () => void }) {
  return (
    <BottomSheet title="錄音" closeLabel={false} onClose={onClose}>
      <Tape onDone={onDone} />
    </BottomSheet>
  );
}
function Tape({ onDone }: { onDone: (p: Picked) => void }) {
  const { c, sp, sz } = useTheme();
  const close = useSheetDismiss();
  const rec = useRef<Recording | null>(null);
  const [now, setNow] = useState({ sec: 0, level: 0 });
  const [bad, setBad] = useState<string | null>(null);
  const [on, setOn] = useState(false);
  useQuiet(!bad);
  /** 錄滿了要做的事。 */
  const end = useRef<() => unknown>(() => undefined);
  useEffect(() => {
    let live = true;
    let frame = 0;
    let begin = 0;
    let shown = 0;
    const tick = () => {
      if (!live || !rec.current) return;
      const at = performance.now();
      if (at - begin > MAX * 1000) return void end.current();
      if (at - shown > 90) {
        shown = at;
        setNow({ sec: (at - begin) / 1000, level: rec.current.level() });
      }
      frame = requestAnimationFrame(tick);
    };
    startRecord().then(
      (r) => {
        if (!live) return r.cancel();
        rec.current = r;
        begin = performance.now();
        setOn(true);
        tick();
      },
      (e) => live && setBad(errorText(e)),
    );
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      rec.current?.cancel();
      rec.current = null;
    };
  }, []);
  const finish = async () => {
    const r = rec.current;
    if (!r) return;
    rec.current = null;
    const file = await r.stop();
    if (now.sec < 1) return flashText("太短了，沒有錄到", "bad"), close();
    close(() => onDone(file));
  };
  useEffect(() => {
    end.current = finish;
  });
  if (bad) return <ErrorLine message={bad} />;
  const size = sz(96);
  return (
    <View style={{ gap: sp(18), alignItems: "center", paddingVertical: sp(10) }}>
      <View style={{ width: size * 1.6, height: size * 1.6, alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", width: size, height: size, borderRadius: size, backgroundColor: c.dangerSoft, transform: [{ scale: 1 + now.level * 0.6 }] }} />
        <View style={{ width: size * 0.8, height: size * 0.8, borderRadius: size, backgroundColor: c.dangerFill, alignItems: "center", justifyContent: "center" }}>
          <Icon name="ph-microphone-fill" size={36} color={c.textOnAccent} />
        </View>
      </View>
      <Text variant="display" style={{ fontVariant: ["tabular-nums"] }}>
        {clock(Math.floor(now.sec))}
      </Text>
      <Text tone="muted">{on ? "正在錄。錄的時候請不要關螢幕、不要切到別的 App。" : "準備麥克風…"}</Text>
      <View style={{ flexDirection: "row", gap: sp(10), alignSelf: "stretch" }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="不要了" onPress={() => close()} />
        </View>
        <View style={{ flex: 1.4 }}>
          <Button fullWidth label="好了" disabled={!on} onPress={() => void finish()} />
        </View>
      </View>
    </View>
  );
}
