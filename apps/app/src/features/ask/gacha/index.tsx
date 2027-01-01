/**
 * 扭蛋抽問題（杜杜龍 2026-12-29 選的「搖一搖」）：按大按鈕、或拿起手機用力搖一陣子（後台可以調），抽出一題放進輸入框，按「送出」才真的問。
 * 上面的工具列、下面的輸入框是聊天室本來那兩條；這裡是中間那一塊，包括「全部題目」。
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { useQuiet, useVoice } from "@kit/feel";
import { fade, useReducedMotion, useTheme } from "@kit/theme";
import { through } from "@kit/theme/through.ts";
import { gacha, z } from "@kit/theme/tokens.ts";
import { Icon, Pill, Press, Text } from "@kit/ui";
import { fitLine } from "@kit/ui/fit-line.ts";
import { useMusicOn } from "@kit/ui/sound-key.tsx";
import { usePrefs } from "@kit/store";
import { isMuted } from "@kit/store/prefs-core.ts";
import { ASK_RULES } from "@shared/ask-rules.ts";
import { type AskBag, type AskBoard, sameAsk } from "@shared/asks.ts";
import { underBox } from "../box.tsx";
import { typeAsk } from "../store.ts";
import { ballsOf, drawOne, type Item } from "./core.ts";
import { GachaList } from "./list.tsx";
import { buzz, canShake, listenShake, readyShake } from "./motion";
import { Scene } from "./scene";
import type { Beat, SceneHandle } from "./scene-types.ts";
import { createSound } from "./sound";
import { Shaky } from "./shaky.tsx";
import { MuteTip } from "./tip.tsx";

/** 紙條出來以後，看得到字了才飛進輸入框。 */
const READ_MS = 950;
const FLY_MS = 420;
export type GachaView = "draw" | "list";
type Props = { path: string; board: AskBoard; bag: AskBag; view: GachaView; onView: (v: GachaView) => void };
/** 這一題現在為什麼不能問；空白＝可以。和建議問題同一個規矩（talk.tsx 的 Hints）。 */
export const whyNot = (board: AskBoard, q: string): string => (!board.open ? underBox(board) : board.soft && !isFree(board, q) ? board.soft : "");
export const isFree = (board: AskBoard, q: string): boolean => (board.free ?? []).some((x) => sameAsk(x) === sameAsk(q));

export default function Gacha({ path, board, bag, view, onView }: Props) {
  const [sound] = useState(createSound);
  const prefs = usePrefs();
  const voice = useVoice();
  const muted = isMuted(prefs, useMusicOn());
  const music = prefs.music && !muted && !voice;
  // 平常的背景音樂讓開，換扭蛋自己的。
  useQuiet(true);
  const { song, sfx } = board.volume ?? { song: ASK_RULES.songVol, sfx: ASK_RULES.sfxVol };
  useEffect(() => sound.volume({ song: song / 100, sfx: sfx / 100 }), [sound, song, sfx]);
  useEffect(() => sound.music(music), [sound, music]);
  useEffect(() => () => sound.stop(), [sound]);
  // 進「全部題目」再回來，剛剛抽過的還是先不要出現。
  const seen = useRef({ list: new Set<string>(), last: "" });
  if (view === "list")
    return (
      <GachaList
        bag={bag} board={board} path={path} onBack={() => onView("draw")}
        onPick={(q) => {
          sound.play("fly");
          typeAsk(path, q);
        }}
      />
    );
  return (
    <Draw
      path={path} board={board} bag={bag} seen={seen.current} sound={sound} muted={muted}
      onList={() => {
        sound.play("list");
        onView("list");
      }}
    />
  );
}
type DrawProps = Pick<Props, "path" | "board" | "bag"> & { seen: { list: Set<string>; last: string }; sound: ReturnType<typeof createSound>; muted: boolean; onList: () => void };
function Draw({ path, board, bag, seen, sound, muted, onList }: DrawProps) {
  const { fs, sp } = useTheme();
  const calm = useReducedMotion();
  const scene = useRef<SceneHandle>(null);
  const [phase, setPhase] = useState<"rest" | "busy" | "shown">("rest");
  const [got, setGot] = useState<Item | null>(null);
  const [fly, setFly] = useState(false);
  const [floor, setFloor] = useState(0);
  const [high, setHigh] = useState(600);
  /** 下面那一列按鈕多寬。 */
  const [wide, setWide] = useState(0);
  // 這一塊很矮（鍵盤打開、字放得很大）：按鈕小一點，紙條才有地方。
  const tight = high < 430;
  /** 按鈕上的字最多放大到一倍半：再大就把蛋擠不見了。題目那張紙條照他的設定放大。 */
  const cap = (n: number) => Math.round(Math.min(fs(n), n * (tight ? 1 : 1.5)));
  const [can, setCan] = useState(canShake);
  /** 搖到幾成了：按鈕從左邊慢慢填滿，知道還要再搖。 */
  const [done, setDone] = useState(0);
  const now = useRef<Item | null>(null);
  const waits = useRef<ReturnType<typeof setTimeout>[]>([]);
  const clear = () => waits.current.splice(0).forEach(clearTimeout);
  useEffect(() => () => waits.current.forEach(clearTimeout), []);
  // 抽到的那一題送出去以後題目會少一題：這一輪的蛋先不要換，免得抽到一半整堆重來。
  const [held, setHeld] = useState(bag);
  if (phase === "rest" && held !== bag) setHeld(bag);
  const any = held.list.length > 0;
  const balls = useMemo(() => ballsOf(any ? 1 : 0, gacha.caps.length, Math.random), [any]);
  /** 這一次抽出來的蛋是什麼顏色，紙條的框跟著它。 */
  const [hue, setHue] = useState(0);

  const draw = () => {
    if (phase === "busy") return;
    const x = drawOne(bag.list, seen.list, seen.last, Math.random());
    if (!x) return;
    if (bag.list.every((y) => seen.list.has(y.q))) seen.list.clear();
    seen.list.add(x.q);
    seen.last = x.q;
    now.current = x;
    clear();
    setFly(false);
    setGot(null);
    setPhase("busy");
    scene.current?.reset();
    scene.current?.draw();
  };
  const put = (x: Item) => {
    if (whyNot(board, x.q)) return;
    if (calm) return typeAsk(path, x.q);
    waits.current.push(
      setTimeout(() => (setFly(true), sound.play("fly")), READ_MS),
      setTimeout(() => (typeAsk(path, x.q), setFly(false)), READ_MS + FLY_MS),
    );
  };
  const beat = (name: Beat, power = 0) => {
    if (name === "tap") return sound.tap(power), buzz(power >= 5 ? [20, 30, 40, 30, 60] : power ? 10 + power * 6 : 6);
    if (name === "knock") return sound.hit(Math.min(1, power));
    if (name === "hit") return sound.hit(power);
    if (name === "tick") return sound.tick(power), buzz(18);
    if (name === "mix") return sound.play("mix"), buzz([25, 60, 25, 60, 30, 60, 35, 60, 40]);
    if (name === "lift") return sound.play("lift");
    if (name === "open") return sound.play("open"), buzz([60, 40, 90]);
    sound.play("card");
    setGot(now.current);
    setPhase("shown");
    if (now.current) put(now.current);
  };
  const { hard, sec } = board.shake ?? { hard: ASK_RULES.shakeHard, sec: ASK_RULES.shakeSec };
  const act = useRef({ draw });
  useEffect(() => {
    act.current = { draw };
  });
  // 每次進來都自己開始感測，不用再按（杜杜龍 2027-01-01）。
  useEffect(() => readyShake(setCan), []);
  useEffect(() => {
    if (can !== "on") return;
    return listenShake({ rule: { hard, sec }, onDone: (x) => setDone(Math.round(x * 20) / 20), onShake: () => (setDone(0), act.current.draw()), onNudge: (p, x, y) => scene.current?.nudge(p * 0.5, x, y), onLean: (x, y) => scene.current?.lean(x, y) });
  }, [can, hard, sec]);

  const none = !bag.list.length;
  // 兩顆強制同一列：「全部」固定寬，大按鈕的字照剩下的寬度縮。
  const [side, pic] = tight ? [62, 34] : [78, 44];
  const size = fitLine("搖一搖抽扭蛋", wide && wide - side - 10 - pic * 1.24 - 38, cap(tight ? 22 : 27), 13);
  const press = () => {
    sound.play("press");
    draw();
  };
  const why = got ? whyNot(board, got.q) : "";
  return (
    <View {...({ dataSet: { gacha: "" } } as object)} onLayout={(e) => setHigh(e.nativeEvent.layout.height)} style={{ flex: 1, minHeight: 0, overflow: "hidden", backgroundColor: gacha.wall[1] }}>
      {floor ? <Scene ref={scene} balls={balls}
          pick={() => {
            const next = Math.floor(Math.random() * gacha.caps.length);
            setHue(next);
            return next;
          }}
          floor={floor} calm={calm} onBeat={beat} /> : null}
      <View role="status" style={[{ flex: 1, minHeight: 0, zIndex: z.raised, paddingHorizontal: tight ? 10 : sp(20), justifyContent: !got && !none && !tight ? "flex-start" : "center", alignItems: "center" }, through]}>
        {got && phase === "shown" ? <Note key={got.q} item={got} hue={hue} why={why} free={isFree(board, got.q)} fly={fly} tight={tight} /> : phase === "rest" && muted && !none ? <MuteTip small={tight} /> : none ? <Empty /> : null}
      </View>
      <View onLayout={(e) => setFloor(Math.round(e.nativeEvent.layout.height))} style={[{ alignItems: "center", paddingHorizontal: tight ? 10 : 14, paddingTop: tight ? 8 : 18, paddingBottom: tight ? 6 : 16 }, through]}>
        <View onLayout={(e) => setWide(e.nativeEvent.layout.width)} style={{ width: "100%", maxWidth: 480, flexDirection: "row", alignItems: "stretch", gap: tight ? 8 : 10, marginBottom: 9 }}>
          <View {...({ dataSet: phase === "rest" && !none ? { breathe: "" } : undefined } as object)} style={{ flex: 1, minWidth: 0 }}>
            <Press
              label={got ? "再抽一顆扭蛋" : "搖一搖抽扭蛋"} onPress={press} sound={false} disabled={none || phase === "busy"}
              style={{ minHeight: tight ? 58 : 82, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4, paddingHorizontal: 10, paddingVertical: tight ? 2 : 8, borderRadius: 60, borderWidth: 5, borderColor: gacha.ink, backgroundColor: gacha.white, backgroundImage: `linear-gradient(${gacha.white}, ${gacha.cream} 55%, ${gacha.glow})`, boxShadow: `0px 9px 0px ${gacha.edge}, 0px 18px 26px ${fade(gacha.ink, 0.35)}, inset 0px -7px 0px ${fade(gacha.tip, 0.55)}`, opacity: none ? 0.55 : 1 } as object}
            >
              {done && phase !== "busy" ? <View aria-hidden style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: `${Math.round(done * 100)}%`, borderRadius: 60, backgroundColor: fade(gacha.tip, 0.6) }} /> : null}
              <Shaky size={pic} />
              <Text bold center fixed lines={1} style={{ color: gacha.ink, fontSize: size, lineHeight: size * 1.35, fontWeight: "900", flexShrink: 1 }}>
                {phase === "busy" ? "搖搖搖…" : done ? "再用力搖…" : got ? "再抽一顆" : "搖一搖抽扭蛋"}
              </Text>
            </Press>
          </View>
          <Press label={`全部題目，${bag.list.length} 題`} onPress={onList} sound={false} style={{ width: side, alignItems: "center", justifyContent: "center", gap: tight ? 0 : 2, borderRadius: tight ? 22 : 30, borderWidth: 4, borderColor: gacha.ink, backgroundColor: gacha.white, boxShadow: `0px 7px 0px ${gacha.edge}` }}>
            <Icon name="list" size={tight ? 22 : 28} fixed color={gacha.ink} />
            <Text bold fixed lines={1} style={{ color: gacha.ink, fontSize: tight ? 16 : 20, lineHeight: tight ? 21 : 26, fontWeight: "900" }}>
              全部
            </Text>
          </Press>
        </View>
      </View>
    </View>
  );
}
/** 打開以後的紙條。 */
function Note({ item, hue, why, free, fly, tight }: { item: Item; hue: number; why: string; free: boolean; fly: boolean; tight: boolean }) {
  const { fs, sp } = useTheme();
  // 地方很小的時候，題目最重要：說明先收起來，字也不要放到一個畫面只剩兩個字。
  const size = Math.round(tight ? Math.min(fs(24), 34) : Math.min(fs(26), 48));
  const [, base, low] = gacha.caps[hue]!;
  const text = (
    <Text center bold fixed style={{ color: gacha.ink, fontSize: size, lineHeight: Math.round(size * 1.42), fontWeight: "900" }}>
      {item.q}
    </Text>
  );
  return (
    <View {...({ dataSet: { in: "pill" } } as object)} style={{ width: "100%", maxWidth: 440, maxHeight: "100%", borderRadius: 30, borderWidth: 5, borderColor: base, backgroundColor: gacha.white, boxShadow: `0px 10px 0px ${low}, 0px 24px 44px ${fade(gacha.ink, 0.45)}` }}>
      <ScrollView {...({ dataSet: { scroll: "" } } as object)} style={{ flexGrow: 0 }} contentContainerStyle={{ alignItems: "center", gap: tight ? 6 : sp(14), paddingHorizontal: tight ? 14 : sp(20), paddingTop: tight ? 10 : sp(20), paddingBottom: tight ? 10 : sp(18) }}>
        {text}
        {free ? <Pill tone="success" label="免扣次數" /> : null}
        {why || !tight ? (
          <Text variant="callout" bold center style={{ color: why ? low : gacha.soft }}>
            {why || "放進下面的輸入框了，按送出就問"}
          </Text>
        ) : null}
      </ScrollView>
      {fly ? (
        <View aria-hidden {...({ dataSet: { in: "drop" } } as object)} style={{ position: "absolute", left: 0, right: 0, top: "40%", alignItems: "center", pointerEvents: "none" }}>
          <View style={{ borderRadius: 24, borderWidth: 3, borderColor: base, backgroundColor: gacha.white, paddingHorizontal: sp(16), paddingVertical: sp(8) }}>{text}</View>
        </View>
      ) : null}
    </View>
  );
}
function Empty() {
  return (
    <View style={{ borderRadius: 24, borderWidth: 3, borderColor: gacha.ink, backgroundColor: gacha.white, padding: 20 }}>
      <Text variant="title" center style={{ color: gacha.ink }}>
        題目都問過了
      </Text>
      <Text center style={{ color: gacha.soft }}>
        他有新的分享，就會有新的題目
      </Text>
    </View>
  );
}
