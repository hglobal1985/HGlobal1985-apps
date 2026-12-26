/** 自己挑一段：拖黃色那一格換位置，按「換成這一段」才重新剪好、換掉原本那一支。 */
import { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, choiceSheet, type Picked, Text, useSheetDismiss } from "@kit/ui";
import { OPENER_SECONDS, openerClash, openerEnd, openerRandom } from "@shared/openers.ts";
import { sizeText } from "@shared/text.ts";
import { clock } from "@shared/time.ts";
import { ClipVideo } from "./clip-video";
import type { Cut } from "./cuts.ts";
import { openTape, type Tape } from "./cutter";
import { Strip } from "./strip.tsx";

/** 長條上放幾張小圖。 */
const PICS = 8;
/** 原本影片的幾張小圖，抓到一張放一張；抓不到不影響挑。關掉面板就把影片放掉。 */
function usePics(file: Blob): readonly (string | null)[] {
  const [pics, setPics] = useState<readonly (string | null)[]>(() => Array<null>(PICS).fill(null));
  useEffect(() => {
    let gone = false;
    let tape: Tape | null = null;
    const made: string[] = [];
    void (async () => {
      tape = await openTape(file);
      if (gone) return tape.close();
      await tape.frames(Array.from({ length: PICS }, (_, i) => ((i + 0.5) / PICS) * tape!.long), 160, (i, uri) => {
        made.push(uri);
        if (gone) URL.revokeObjectURL(uri);
        else setPics((l) => l.map((p, n) => (n === i ? uri : p)));
      });
    })().catch(() => undefined);
    return () => {
      gone = true;
      tape?.close();
      made.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [file]);
  return pics;
}

export function PickSheet({ x, other, from, onUse, onClose }: { x: Cut; /** 同一支影片的另一段從第幾秒開始。 */ other?: number; from: Picked; onUse: (at: number) => void; onClose: () => void }) {
  const { c, sp } = useTheme();
  const [start, setStart] = useState(x.start);
  /** 已經按了「換成這一段」：關的時候不用再問。 */
  const used = useRef(false);
  const pics = usePics(from.file);
  const end = openerEnd(x.long, start);
  const move = (to: number) => setStart(Math.min(Math.max(0, Math.round(to * 10) / 10), x.long - OPENER_SECONDS));
  const clash = other !== undefined && openerClash(start, other);
  const apply = () => {
    used.current = true;
    onUse(start);
  };
  const leave = async (): Promise<boolean> => {
    if (used.current || start === x.start || clash) return true;
    const how = await choiceSheet({ title: "還沒換", message: `挑好的 ${clock(start)}～${clock(end)} 還沒換上去。`, options: [{ key: "go", label: "換成這一段", tone: "primary" }, { key: "drop", label: "放棄", tone: "danger" }], cancel: "繼續挑" });
    if (how === "go") apply();
    return how === "go" || how === "drop";
  };
  return (
    <BottomSheet title="自己挑一段" subtitle={x.name} tall closeLabel={false} onClose={onClose} beforeClose={leave} footer={<Foot why={clash ? "和這支影片的另一段重疊了，往旁邊拖一點" : undefined} same={start === x.start} onRandom={() => setStart(openerRandom(x.long, { now: start, other }))} onUse={apply} />}>
      <View style={{ gap: sp(14), paddingBottom: sp(8) }}>
        <View>
          <ClipVideo src={from.uri} from={start} to={end} label={x.name} tall={360} />
          <View style={{ pointerEvents: "none", position: "absolute", left: 0, right: 0, bottom: 10, alignItems: "center" }}>
            <View style={{ backgroundColor: "rgba(0,0,0,0.66)", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 4 }}>
              <Text bold fixed style={{ color: c.onInk }}>
                {clock(start)} – {clock(end)}
              </Text>
            </View>
          </View>
        </View>
        <Text variant="callout" tone="muted">
          整支 {clock(x.long)}・{sizeText(from.size)}
        </Text>
        <Strip long={x.long} start={start} pics={pics} onChange={move} />
        <View style={{ flexDirection: "row", gap: sp(10) }}>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="ph-arrow-left-bold" label="往前 5 秒" disabled={start <= 0} onPress={() => move(start - 5)} />
          </View>
          <View style={{ flex: 1 }}>
            <Button fullWidth size="small" variant="secondary" icon="ph-arrow-right-bold" label="往後 5 秒" disabled={end >= x.long} onPress={() => move(start + 5)} />
          </View>
        </View>
      </View>
    </BottomSheet>
  );
}
function Foot({ why, same, onRandom, onUse }: { why?: string; same: boolean; onRandom: () => void; onUse: () => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  return (
    <View style={{ gap: sp(8), paddingBottom: sp(12) }}>
      {why ? (
        <Text center variant="callout" tone="danger">
          {why}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="cancel" label="取消" onPress={() => close()} />
        </View>
        <View style={{ flex: 1 }}>
          <Button fullWidth variant="secondary" icon="dice" label="隨機" onPress={onRandom} />
        </View>
      </View>
      <Button fullWidth label="換成這一段" disabled={same || !!why} onPress={() => (onUse(), close())} />
    </View>
  );
}
