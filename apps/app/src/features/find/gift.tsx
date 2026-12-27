/** 幫我挑一個：左邊的光一格一格走、越走越慢，停在哪一區就從那一區給他一個。挑什麼由伺服器決定（GET /find/gift：現在真的能播的，沒看過的優先）。 */
import { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { api, errorText, withQuery } from "@kit/data";
import { Cover } from "@kit/content";
import { feel } from "@kit/feel";
import { go, useLayer } from "@kit/layers";
import { radius, shadow, useReducedMotion, useTheme } from "@kit/theme";
import { Button, EmptyState, Icon, IconButton, Overlay, Press, Text } from "@kit/ui";
import { fitBlock } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { clock } from "@shared/time.ts";
import type { FindGift } from "@shared/walk/find.ts";
import { HEAD_LOOK } from "./looks.ts";
import { lampSteps } from "./menu-shape.ts";

/** 還沒收到答案時，光先用這個速度走。 */
const RUN_MS = 70;
export type Draw = {
  /** 光走到第幾區；沒有在抽是 null。 */
  lamp: number | null;
  gift: FindGift | null;
  fail: string | null;
  busy: boolean;
  start: () => void;
  close: () => void;
};
/** keys＝左邊由上到下是哪幾區；at＝現在看到第幾區；onZone＝光停下來了，右邊也到那一區。 */
export function useDraw(keys: readonly HeadKey[], at: { readonly current: number | null }, onZone: (i: number) => void): Draw {
  const calm = useReducedMotion();
  const [lamp, setLamp] = useState<number | null>(null);
  const [gift, setGift] = useState<FindGift | null>(null);
  const [fail, setFail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** 剛剛挑過的：再挑一次不要又是它。 */
  const had = useRef<string[]>([]);
  const run = useRef({ id: 0, timer: undefined as ReturnType<typeof setTimeout> | undefined });
  const stop = () => {
    run.current.id++;
    clearTimeout(run.current.timer);
  };
  useEffect(() => {
    const r = run.current;
    return () => clearTimeout(r.timer);
  }, []);
  const close = () => {
    stop();
    setBusy(false);
    setLamp(null);
    setGift(null);
    setFail(null);
  };
  const start = () => {
    stop();
    const id = run.current.id;
    const [n, live] = [keys.length, () => run.current.id === id];
    setGift(null);
    setFail(null);
    setBusy(true);
    let now = lamp ?? at.current ?? 0;
    const light = (i: number) => {
      now = i % n;
      setLamp(now);
    };
    let answer: FindGift | null = null;
    const show = (g: FindGift) => {
      setBusy(false);
      setGift(g);
      if (g.tile) {
        had.current = [...had.current, g.tile.id].slice(-40);
        feel("done");
      }
    };
    const walk = (g: FindGift) => {
      const to = g.head ? keys.indexOf(g.head) : -1;
      if (calm || !g.tile) {
        setLamp(to >= 0 ? to : null);
        if (to >= 0) onZone(to);
        return show(g);
      }
      const steps = lampSteps(n, now, to >= 0 ? to : now);
      const next = (k: number) => {
        if (!live()) return;
        if (k >= steps.length) {
          if (to >= 0) onZone(to);
          run.current.timer = setTimeout(() => live() && show(g), 180);
          return;
        }
        run.current.timer = setTimeout(() => {
          if (!live()) return;
          light(now + 1);
          feel("tap");
          next(k + 1);
        }, steps[k]);
      };
      next(0);
    };
    const wait = () => {
      if (!live()) return;
      if (answer) return walk(answer);
      if (!calm) light(now + 1);
      run.current.timer = setTimeout(wait, RUN_MS);
    };
    if (!calm) light(now);
    wait();
    api<FindGift>("GET", withQuery("/find/gift", { not: had.current.join(",") || null })).then(
      (g) => (answer = g),
      (e: unknown) => {
        if (!live()) return;
        stop();
        setBusy(false);
        setLamp(null);
        setFail(errorText(e));
      },
    );
  };
  return { lamp, gift, fail, busy, start, close };
}
/** 抽到的那一張。 */
export function GiftCard({ draw: d, title }: { draw: Draw; /** 停在哪一區。 */ title: (key: HeadKey) => string }) {
  const { c, fs, sp, tint } = useTheme();
  useLayer(true, d.close);
  const g = d.gift;
  const t = g?.tile ?? null;
  const look = g?.head ? HEAD_LOOK[g.head] : null;
  return (
    <Overlay label="幫你挑好了">
      <Press squeeze="none" sound={false} label="關閉" tabIndex={-1} onPress={d.close} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: c.dim, opacity: 0.55, ...({ cursor: "default" } as object) }} />
      <View {...({ dataSet: { in: "pop" } } as object)} style={{ width: "88%", maxWidth: 400, maxHeight: "92%", margin: "auto", borderRadius: 20, borderWidth: 3, borderColor: c.gold, backgroundColor: c.surface, boxShadow: shadow.lift, overflow: "hidden" }}>
        <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: sp(14), gap: sp(10) }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, minHeight: 40 }}>
            <Icon name={look?.icon ?? "ph-gift-fill"} size={22} color={look ? tint(look.tint) : c.accentText} />
            <Text variant="callout" bold tone="muted" style={{ flex: 1 }}>
              {g?.head ? title(g.head) : "幫我挑一個"}
            </Text>
            <IconButton icon="close" label="關閉" onPress={d.close} />
          </View>
          {t ? (
            <>
              <Cover pic={t.pic} title={t.title} tint={t.tint} w={370} radius={radius.md} time={t.seconds ? clock(t.seconds) : ""} eager />
              <Text fixed bold center style={{ fontSize: fitBlock(t.title, 300, fs(22) * 1.25 * 2, fs(22), 15), lineHeight: fitBlock(t.title, 300, fs(22) * 1.25 * 2, fs(22), 15) * 1.25 }}>
                {t.title}
              </Text>
              <Text variant="callout" tone="muted" center lines={2}>
                {t.sub}
              </Text>
              {g!.why === "seen" ? (
                <Text variant="caption" tone="accent" center>
                  你都看過了，這一個可以再看一次
                </Text>
              ) : null}
              <Button fullWidth icon="play" label="就看這一個" onPress={() => (d.close(), go(t.path))} />
            </>
          ) : (
            <EmptyState compact title={d.fail ?? "現在沒有可以播的內容"} body={d.fail ? undefined : "登入、報名以後就會有。"} />
          )}
          {t || d.fail ? <Button fullWidth variant="secondary" icon="refresh" label="再挑一次" onPress={d.start} /> : null}
        </ScrollView>
      </View>
    </Overlay>
  );
}
