/** 幫我挑一門：拆禮物，跑出一門現在就能看、還沒看過的。 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { type HostInstance, Pressable, View } from "react-native";
import { api, errorText } from "@kit/data";
import { useLayer } from "@kit/layers";
import { useSession } from "@kit/session";
import { useSkin } from "@kit/skin";
import { shadow, useLayout, useReducedMotion, useTheme } from "@kit/theme";
import { Cover, minutesText } from "@kit/content";
import { Button, IconButton, Overlay, Text } from "@kit/ui";
import type { FindGift } from "@shared/walk/find.ts";
import { popLid, shakeLid } from "./motion";
import { allowShake, onShake, shakeState } from "./shake";

/** 盒子至少搖這麼久才打開；網路慢就搖到拿到為止。 */
const SHAKE_MS = 750;
const LID_MS = 260;
type Step = { at: "box" | "lid" } | { at: "out"; gift: FindGift } | { at: "bad"; why: string };
const WHY: Record<FindGift["why"], string> = { "": "", seen: "能直接看的你全都看過了，太厲害了！有新的我再幫你挑。", none: "現在沒有可以直接看的課。登入或報名以後，能看的會變多。" };

export default function Gift({ onClose }: { onClose: () => void }) {
  const { c, sp, simple, big } = useTheme();
  const { large } = useLayout();
  const { cheer } = useSkin();
  const { state } = useSession();
  const quiet = useReducedMotion() || simple;
  const [step, setStep] = useState<Step>({ at: "box" });
  const [turn, setTurn] = useState(0);
  const [shake, setShake] = useState(shakeState);
  const had = useRef<string[]>([]);
  const happy = useRef(cheer);
  useEffect(() => {
    happy.current = cheer;
  }, [cheer]);
  useLayer(true, onClose);
  useEffect(() => {
    let off = false;
    let timer: ReturnType<typeof setTimeout>;
    const wait = (ms: number) => new Promise<void>((go) => (timer = setTimeout(go, quiet ? 0 : ms)));
    void (async () => {
      try {
        const [gift] = await Promise.all([api<FindGift>("GET", `/find/gift?not=${had.current.join(",")}`), wait(SHAKE_MS)]);
        if (off) return;
        if (gift.tile) {
          had.current = [...had.current, gift.tile.id].slice(-40);
          setStep({ at: "lid" });
          await wait(LID_MS);
          if (off) return;
          if (!quiet) happy.current("badge");
        }
        setStep({ at: "out", gift });
      } catch (e) {
        if (!off) setStep({ at: "bad", why: errorText(e) });
      }
    })();
    return () => {
      off = true;
      clearTimeout(timer);
    };
  }, [turn, quiet]);
  const again = useCallback(() => {
    setStep({ at: "box" });
    setTurn((n) => n + 1);
  }, []);
  // 已經拆開了，再搖一次就再挑一次。
  const done = step.at === "out" || step.at === "bad";
  useEffect(() => (done && shake === "on" ? onShake(again) : undefined), [done, shake, again]);
  // 字很大的時候兩顆按鈕上下排，字才不會一個一行。
  const half = big ? undefined : ({ flex: 1 } as const);
  const tile = step.at === "out" ? step.gift.tile : null;
  return (
    <Overlay label="幫我挑一門">
      <Pressable aria-label="關閉" tabIndex={-1} onPress={onClose} {...({ dataSet: { in: "fade" } } as object)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.dim, opacity: 0.62 }} />
      <View style={[{ flex: 1, alignItems: "center", justifyContent: "center", padding: 20 }, { pointerEvents: "box-none" }]}>
        {!done ? (
          <Box open={step.at === "lid"} still={quiet} />
        ) : (
          <View {...({ dataSet: { in: "pop" } } as object)} style={{ width: "100%", maxWidth: large ? 380 : 320, maxHeight: "100%", borderRadius: 18, backgroundColor: c.surface, boxShadow: shadow.lift, overflow: "hidden" }}>
            {tile ? <Cover pic={tile.pic} title={tile.title} tint={tile.tint} w={large ? 380 : 320} eager /> : null}
            <View style={{ padding: sp(16), gap: sp(6) }}>
              {tile && step.at === "out" ? (
                <>
                  <Text variant="headline" lines={3}>
                    {tile.title}
                  </Text>
                  <Text variant="callout" tone="muted" lines={2}>
                    {step.gift.course}
                  </Text>
                  <Text variant="callout" tone="muted">
                    {[state === "member" ? "你還沒看過" : "", tile.seconds ? minutesText(Math.max(1, Math.round(tile.seconds / 60))) : ""].filter(Boolean).join("・")}
                  </Text>
                </>
              ) : (
                <Text style={{ paddingRight: 32 }}>{step.at === "bad" ? step.why : step.at === "out" ? WHY[step.gift.why] : ""}</Text>
              )}
              <View style={{ flexDirection: big ? "column-reverse" : "row", gap: sp(10), marginTop: sp(6) }}>
                {tile || step.at === "bad" ? (
                  <View style={half}>
                    <Button label="再挑一次" variant="secondary" onPress={again} />
                  </View>
                ) : null}
                <View style={half}>{tile ? <Button label="去看" href={tile.path} /> : <Button label="知道了" onPress={onClose} />}</View>
              </View>
              {tile && shake === "ask" ? <Button label="打開搖一搖" variant="ghost" onPress={() => void allowShake().then((ok) => setShake(ok ? "on" : "no"))} /> : null}
            </View>
            <View style={{ position: "absolute", top: 4, right: 4, borderRadius: 999, overflow: "hidden" }}>
              {tile ? <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.dim, opacity: 0.45 }} /> : null}
              <IconButton icon="close" label="關閉" color={tile ? c.textOnAccent : c.text} onPress={onClose} />
            </View>
          </View>
        )}
      </View>
    </Overlay>
  );
}
/** 禮物盒：蓋子一直抖，打開時飛走。 */
function Box({ open, still }: { open: boolean; still: boolean }) {
  const { c } = useTheme();
  const lid = useRef<HostInstance>(null);
  useLayoutEffect(() => {
    if (!still) (open ? popLid : shakeLid)(lid.current);
  }, [open, still]);
  const bow = { position: "absolute", top: -30, width: 44, height: 34, borderWidth: 8, borderColor: c.gold } as const;
  return (
    <View aria-label="正在幫你挑" style={{ width: 170, height: 176 }}>
      <View style={{ position: "absolute", left: 10, right: 10, bottom: 0, height: 118, borderBottomLeftRadius: 14, borderBottomRightRadius: 14, backgroundColor: c.accent, overflow: "hidden", alignItems: "center" }}>
        <View style={{ width: 26, height: "100%", backgroundColor: c.gold }} />
      </View>
      <View ref={lid} style={{ position: "absolute", left: 0, right: 0, top: 26, height: 36, borderRadius: 8, backgroundColor: c.accent, borderBottomWidth: 3, borderBottomColor: c.gold, alignItems: "center" }}>
        <View style={{ width: 26, height: "100%", backgroundColor: c.gold }} />
        <View style={[bow, { left: 44, borderTopLeftRadius: 24, borderTopRightRadius: 20, borderBottomLeftRadius: 24, transform: [{ rotate: "18deg" }] }]} />
        <View style={[bow, { right: 44, borderTopLeftRadius: 20, borderTopRightRadius: 24, borderBottomRightRadius: 24, transform: [{ rotate: "-18deg" }] }]} />
      </View>
    </View>
  );
}
