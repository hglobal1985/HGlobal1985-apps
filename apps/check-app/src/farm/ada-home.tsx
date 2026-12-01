/**
 * 「美國總部亞達城」風格的學員首頁（杜杜龍 2026-12-02）：空拍廣場。
 * - 上方是交誼廳（點它進交誼廳：任務、商店、圖鑑、排行、展覽館、國旗…所有原本的功能都在裡面）。
 * - 中間是石牆圓花壇＋不鏽鋼地球；花壇依堂數自動切成 N 塊扇形（3 堂、6 堂、9 堂…都會自動排），每塊＝一堂；點花圃選那一堂並列出作業。
 * - 沒有底部選單：左上角頭像＝「我的」，右上「老師回覆」＝通知，「開始作業」直接去這堂第一個還沒完成的作業。
 * - 到處都會動：雲飄、蝴蝶飛、地球與噴水池閃光、小雞跳跳會走到你選的那一堂、目前這堂的花圃一閃一閃、按鈕彈簧與搖一搖。
 * 只有「美國總部亞達城」風格（theme = ada）的學員會看到；老師、管理員仍用一般頁面。
 */
import { router } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View, type LayoutChangeEvent, type TextStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { SvgXml } from "react-native-svg";
import type { ActivityView, ItemCard } from "@check/contract";
import { StatusChip } from "@/features/items";
import { dueText, leftText } from "@/format";
import { Avatar, goBack, Sheet, T } from "@/kit";
import { useSession } from "@/state/session";
import { AMWAY_MARKETS } from "./ada-flag-data";
import { WavingFlag } from "./ada-flags";
import { butterflyXml, chickXml, cloudXml, fillOf, globeSvg, GLOBE, HALL, PLANTER, plazaXml, POLE, SIGN, VIEW_H, VIEW_W, wedgesOf } from "./ada-art";
import { useReduceMotion } from "./anim";
import { Hop, Squish, StarsRow, Twinkle, useWiggle } from "./fx";
import { useAdaHomeFlag } from "./ada-dock";
import { levelOf, titleOf } from "./fx-game";
import { Sprite } from "./sprite";
import { Crop, type CropState } from "./ui";

const INK = "#4a3a5a";
const AnimatedPath = Animated.createAnimatedComponent(Path);

/** 外圈深色描邊的字（遊戲標題字）。 */
function OutlinedText({ children, size, color = "#fff", style }: { children: string; size: number; color?: string; style?: TextStyle }) {
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center", ...style };
  const offs: [number, number][] = [[-2, 0], [2, 0], [0, -2], [0, 2], [-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]];
  return (
    <View>
      {offs.map(([x, y], i) => (
        <Text key={i} style={[base, { position: "absolute", left: x, top: y, right: -x, color: INK }]}>{children}</Text>
      ))}
      <Text style={[base, { color }]}>{children}</Text>
    </View>
  );
}

const chip = { backgroundColor: "#fffdf0", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 20, borderTopRightRadius: 10, borderBottomRightRadius: 18, borderBottomLeftRadius: 10 } as const;

type Row = { id: string; title: string; items: ItemCard[]; states: CropState[]; ratio: number; stars: number; pts: number; dueAt: string | null };

/** 蝴蝶：繞著花壇慢慢飛。 */
function Butterfly({ w }: { w: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(Animated.timing(v, { toValue: 1, duration: 11000, easing: Easing.linear, useNativeDriver: true }));
    a.start();
    return () => a.stop();
  }, [v, reduce]);
  const k = [0, 0.2, 0.4, 0.6, 0.8, 1];
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        transform: [
          { translateX: v.interpolate({ inputRange: k, outputRange: [w * 0.12, w * 0.4, w * 0.78, w * 0.6, w * 0.25, w * 0.12] }) },
          { translateY: v.interpolate({ inputRange: k, outputRange: [w * 0.62, w * 0.5, w * 0.6, w * 0.78, w * 0.7, w * 0.62] }) },
          { rotate: v.interpolate({ inputRange: k, outputRange: ["-8deg", "10deg", "-6deg", "8deg", "-10deg", "-8deg"] }) },
        ],
      }}
    >
      <Hop height={4} pause={0}>
        <SvgXml xml={butterflyXml} width={26} height={21} />
      </Hop>
    </Animated.View>
  );
}

/** 雲：慢慢往右飄。 */
function Cloud({ x, y, w, ms, delay = 0 }: { x: number; y: number; w: number; ms: number; delay?: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.delay(delay), Animated.timing(v, { toValue: 1, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [v, ms, delay, reduce]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: x, top: y, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, 46] }) }] }}>
      <SvgXml xml={cloudXml} width={w} height={w * 0.47} />
    </Animated.View>
  );
}

/** 會轉的地球：每 0.11 秒轉 6 度，約 6.6 秒轉一整圈（360 度）；只重畫地球這一小塊。 */
function SpinningGlobe({ s }: { s: number }) {
  const reduce = useReduceMotion();
  const [lon, setLon] = useState(-72);
  useEffect(() => {
    if (reduce) return;
    const id = setInterval(() => setLon((l) => l + 6), 110);
    return () => clearInterval(id);
  }, [reduce]);
  const xml = useMemo(() => globeSvg(GLOBE.cx, GLOBE.cy, GLOBE.r, lon), [lon]);
  const box = (GLOBE.r * 2 + 12) * s;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: (GLOBE.cx - GLOBE.r - 6) * s, top: (GLOBE.cy - GLOBE.r - 6) * s }}>
      <SvgXml xml={xml} width={box} height={box} />
    </View>
  );
}

export function AdaHome({ v }: { v: ActivityView }) {
  useAdaHomeFlag();
  const { me } = useSession();
  const insets = useSafeAreaInsets();
  // 首頁只有一頁、不能上下滑：可用空間量出來，廣場等比例縮到剛好放得進去（不被下方按鈕遮住）
  const [area, setArea] = useState({ w: 390, h: 520 });
  const onArea = (e: LayoutChangeEvent) => setArea({ w: Math.floor(e.nativeEvent.layout.width), h: Math.floor(e.nativeEvent.layout.height) });
  const s = Math.max(0.5, Math.min(area.w / VIEW_W, area.h / VIEW_H, 1.5));
  const W = Math.round(VIEW_W * s);
  const reduce = useReduceMotion();
  const rows: Row[] = useMemo(
    () =>
      v.lessons.map((l) => {
        const states = l.items.map((i) => (i.my?.status ?? "none") as CropState);
        const filled = states.filter((x) => x === "graded" || x === "submitted" || x === "leader_ok").length;
        const ratio = states.length ? filled / states.length : 0;
        return {
          id: l.id,
          title: l.title,
          items: l.items,
          states,
          ratio,
          stars: ratio >= 1 ? 3 : ratio >= 0.6 ? 2 : ratio > 0 ? 1 : 0,
          pts: l.items.reduce((sum, i) => sum + (i.my?.status === "graded" && i.inTotal ? (i.my.points ?? 0) : 0), 0),
          dueAt: l.dueAt,
        };
      }),
    [v.lessons],
  );
  const n = rows.length;
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (sel || !n) return;
    const next = v.lessons.find((l) => l.dueAt && Date.parse(l.dueAt) > Date.now()) ?? v.lessons[n - 1];
    setSel(next?.id ?? null);
  }, [v.lessons, n, sel]);
  const idx = Math.max(0, rows.findIndex((r) => r.id === sel));
  const cur = rows[idx];
  const wedges = useMemo(() => wedgesOf(n), [n]);
  const xml = useMemo(() => plazaXml(rows.map((r) => fillOf(r.ratio))), [rows]);
  const lv = levelOf(v.total);
  const into = (Math.max(0, v.total) % 10) / 10;
  const starsAll = rows.reduce((a, r) => a + r.stars, 0);

  // 小雞走到選中的那一堂
  const chick = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  useEffect(() => {
    const w = wedges[idx];
    if (!w) return;
    const to = { x: (w.cx + 34) * s - 19, y: (w.cy - 40) * s - 8 };
    if (reduce) chick.setValue(to);
    else Animated.spring(chick, { toValue: to, friction: 6, tension: 90, useNativeDriver: false }).start();
  }, [idx, wedges, s, reduce, chick]);

  // 目前這堂的花圃輪廓一閃一閃
  const pulse = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    if (reduce) {
      pulse.setValue(0.9);
      return;
    }
    const a = Animated.loop(Animated.sequence([Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: false }), Animated.timing(pulse, { toValue: 0.25, duration: 650, useNativeDriver: false })]));
    a.start();
    return () => a.stop();
  }, [pulse, reduce]);

  const wiggle = useWiggle(true);
  const press = useRef(new Animated.Value(1)).current;
  const spring = (to: number) => Animated.spring(press, { toValue: to, friction: 4, tension: 260, useNativeDriver: true }).start();

  const todo = cur?.items.find((i) => (i.my?.status ?? "none") === "none" || i.my?.status === "draft" || i.my?.status === "returned");
  const start = () => {
    if (todo) router.push(`/item/${todo.id}`);
    else setOpen(true);
  };
  const pick = (id: string) => {
    setSel(id);
    setOpen(true);
  };
  const plazaH = Math.round(VIEW_H * s);
  const unread = me?.unread ?? 0;
  const left = cur ? leftText(cur.dueAt) : "";

  return (
    <View style={{ flex: 1, backgroundColor: "#86d374", paddingTop: insets.top + 8 }}>
      <View style={{ width: "100%", maxWidth: 480, alignSelf: "center" }}>
        <View>
          {/* 左上：返回、頭像（＝我的）、金幣（總分）、星星 */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 10 }}>
            <Squish onPress={goBack} accessibilityRole="button" accessibilityLabel="回作業清單">
              <View style={[chip, { width: 40, height: 44, alignItems: "center", justifyContent: "center" }]}>
                <Text style={{ fontSize: 26, fontWeight: "900", color: INK, marginTop: -3 }}>‹</Text>
              </View>
            </Squish>
            <Squish onPress={() => router.push("/me")} accessibilityRole="button" accessibilityLabel="我的">
              <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3, paddingLeft: 4, paddingRight: 10 }]}>
                <View style={{ borderWidth: 2.5, borderColor: INK, borderRadius: 22, overflow: "hidden" }}>
                  <Avatar name={me?.name ?? "我"} url={me?.avatarUrl} sizePx={38} />
                </View>
                <View>
                  <Text style={{ fontSize: 13, fontWeight: "900", color: INK }}>{`Lv${lv}`}</Text>
                  <View style={{ width: 54, height: 9, borderRadius: 5, borderWidth: 2, borderColor: INK, backgroundColor: "#fff", overflow: "hidden", marginTop: 2 }}>
                    <View style={{ width: `${Math.round(into * 100)}%`, height: "100%", backgroundColor: "#ffb347" }} />
                  </View>
                </View>
              </View>
            </Squish>
            <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 9, paddingVertical: 5 }]}>
              <Sprite name="coin" px={1.5} />
              <Text style={{ fontSize: 17, fontWeight: "900", color: INK }}>{v.total}</Text>
            </View>
            <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 9, paddingVertical: 5, flex: 1, justifyContent: "center" }]}>
              <Sprite name="star" px={1.5} />
              <Text style={{ fontSize: 15, fontWeight: "900", color: INK }}>{`${starsAll}／${n * 3}`}</Text>
            </View>
          </View>
          <View style={{ alignItems: "center", marginTop: 6, gap: 2 }}>
            <OutlinedText size={29}>{v.activity.title}</OutlinedText>
            <OutlinedText size={13} color="#fff7c2">{`花園 Lv${lv}・${titleOf(lv)}`}</OutlinedText>
          </View>
        </View>
      </View>
      {/* 廣場：占滿標題與底部按鈕之間的空間，等比例縮放，不能上下滑 */}
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }} onLayout={onArea}>
          <View style={{ width: W, height: plazaH }}>
            <SvgXml xml={xml} width={W} height={plazaH} />
            <View pointerEvents="none" style={{ position: "absolute", left: 30 * s, top: (HALL.y + 40) * s }}>
              <Hop height={5} pause={1800}>
                <View style={{ backgroundColor: "#ffd23f", borderWidth: 3, borderColor: INK, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 1, flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Text style={{ fontSize: 15, fontWeight: "900", color: INK }}>交誼廳</Text>
                </View>
              </Hop>
            </View>
            <Cloud x={W * 0.04} y={W * 0.1} w={64} ms={9000} />
            <Cloud x={W * 0.6} y={W * 0.16} w={52} ms={12000} delay={1500} />
            {/* 花圃點擊區＋目前這堂的閃爍輪廓 */}
            <Svg width={W} height={plazaH} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} style={{ position: "absolute", left: 0, top: 0 }}>
              {wedges.map((w, i) => (
                <Path key={rows[i]?.id ?? i} d={w.hit} fill="#000" fillOpacity={0.001} onPress={() => rows[i] && pick(rows[i].id)} />
              ))}
              {wedges[idx] ? <AnimatedPath d={wedges[idx].d} fill="none" stroke="#ff6f91" strokeWidth={5} strokeDasharray="9 6" strokeOpacity={pulse} /> : null}
            </Svg>
            {/* 交誼廳：點整棟建築（要放在花圃點擊層之後，才不會被它蓋住而點不到） */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="交誼廳：任務、商店、圖鑑、排行、展覽館、國旗"
              onPress={() => router.push(`/farm/${v.activity.id}`)}
              style={{ position: "absolute", left: HALL.x * s, top: HALL.y * s, width: HALL.w * s, height: HALL.h2 * s }}
            />
            {/* 堂名牌 */}
            {wedges.map((w, i) => {
              const r = rows[i];
              if (!r) return null;
              const on = i === idx;
              const compact = n >= 10;
              return (
                <Pressable
                  key={r.id}
                  accessibilityRole="button"
                  accessibilityLabel={`${r.title}，${r.stars} 顆星`}
                  accessibilityState={{ selected: on }}
                  onPress={() => pick(r.id)}
                  style={{ position: "absolute", left: w.cx * s - 42, top: w.cy * s - 14, width: 84, alignItems: "center" }}
                >
                  <View style={{ backgroundColor: on ? "#ff6f91" : "#fff2b8", borderWidth: 2.5, borderColor: on ? "#b8345a" : INK, borderTopLeftRadius: 12, borderTopRightRadius: 6, borderBottomRightRadius: 12, borderBottomLeftRadius: 6, paddingHorizontal: compact ? 7 : n > 6 ? 6 : 9 }}>
                    <Text style={{ fontSize: n > 8 ? 10.5 : 12, fontWeight: "900", color: on ? "#fff" : INK }}>{compact ? String(i + 1) : r.title}</Text>
                  </View>
                  {compact ? null : <StarsRow stars={r.stars} size={n > 6 ? 10 : 12} />}
                </Pressable>
              );
            })}
            {/* 地球與噴水池的閃光、蝴蝶、小雞 */}
            <Twinkle size={16} color="#ffffff" delay={0} style={{ left: (GLOBE.cx - 34) * s, top: (GLOBE.cy - 40) * s }} />
            <Twinkle size={12} color="#ffffff" delay={900} style={{ left: (GLOBE.cx + 26) * s, top: (GLOBE.cy - 6) * s }} />
            <Twinkle size={13} color="#ffffff" delay={1700} style={{ left: (GLOBE.cx - 6) * s, top: (GLOBE.cy + 30) * s }} />
            <Twinkle size={12} color="#9fd0e6" delay={400} style={{ left: (PLANTER.cx - 12) * s, top: (PLANTER.cy - 12) * s }} />
            <Twinkle size={10} color="#9fd0e6" delay={1300} style={{ left: (PLANTER.cx + 9) * s, top: (PLANTER.cy + 2) * s }} />
            {/* 石牌上的 AMWAY 刻字 */}
            <View pointerEvents="none" style={{ position: "absolute", left: SIGN.x * s, top: (SIGN.y + 9) * s, width: SIGN.w * s, height: (SIGN.h - 18) * s, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ fontFamily: Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }), fontSize: 13 * s, letterSpacing: 3 * s, fontWeight: "600", color: "#7a6e58", textShadowColor: "#fffdf0", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 }}>AMWAY</Text>
            </View>
            {/* 旗桿頂的台灣國旗（飄揚） */}
            <View pointerEvents="none" style={{ position: "absolute", left: (POLE.x + 2) * s, top: (POLE.top - 2) * s }}>
              <WavingFlag market={AMWAY_MARKETS[1]} width={Math.round(72 * s)} phase={2} />
            </View>
            <SpinningGlobe s={s} />
            <Butterfly w={W} />
            <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, transform: chick.getTranslateTransform() }}>
              <Hop height={9} pause={700}>
                <SvgXml xml={chickXml} width={38} height={38} />
              </Hop>
            </Animated.View>
            {/* 右上：老師回覆（通知也在這裡） */}
            <Squish onPress={() => router.push("/notices")} accessibilityRole="button" accessibilityLabel={`老師回覆，${unread} 則新訊息`} style={{ position: "absolute", right: 8, top: 4 }}>
              <View style={{ alignItems: "center" }}>
                <View style={[chip, { width: 56, height: 56, alignItems: "center", justifyContent: "center", backgroundColor: "#fff2b8" }]}>
                  <Sprite name="letter" px={2.5} />
                  {unread ? (
                    <View style={{ position: "absolute", top: -9, right: -9, minWidth: 24, height: 24, borderRadius: 12, backgroundColor: "#f0453a", borderWidth: 2.5, borderColor: "#fff", alignItems: "center", justifyContent: "center", paddingHorizontal: 3 }}>
                      <Text style={{ color: "#fff", fontWeight: "900", fontSize: 12 }}>{unread > 99 ? "99+" : unread}</Text>
                    </View>
                  ) : null}
                </View>
                <OutlinedText size={12}>老師回覆</OutlinedText>
              </View>
            </Squish>
          </View>
      </View>
      {/* 底部：目前這堂的資訊＋開始作業（獨立一列，不蓋住花園） */}
      <View style={{ paddingBottom: insets.bottom + 10, paddingTop: 4, alignItems: "center", gap: 6 }}>
        {cur ? (
          <View style={[chip, { flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 5 }]}>
            <Text style={{ fontWeight: "900", color: INK, fontSize: 13 }}>{cur.title}</Text>
            <Text style={{ fontWeight: "800", color: INK, fontSize: 13 }}>{left || (cur.dueAt ? dueText(cur.dueAt) : "沒有截止時間")}</Text>
            <Text style={{ fontWeight: "800", color: INK, fontSize: 13 }}>
              本堂 <Text style={{ color: "#2a8a38", fontSize: 16, fontWeight: "900" }}>{cur.pts}</Text> 分
            </Text>
            <StarsRow stars={cur.stars} size={14} />
          </View>
        ) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="開始作業" onPress={start} onPressIn={() => spring(0.93)} onPressOut={() => spring(1)} style={{ width: Math.min(W - 80, 340) }}>
          <Animated.View style={[{ transform: [{ scale: press }] }, wiggle]}>
            <View style={{ height: 54, backgroundColor: "#ff6f91", borderWidth: 4, borderColor: "#b8345a", borderTopLeftRadius: 28, borderTopRightRadius: 12, borderBottomRightRadius: 26, borderBottomLeftRadius: 12, alignItems: "center", justifyContent: "center", shadowColor: "#b8345a", shadowOffset: { width: 3, height: 5 }, shadowOpacity: 0.45, shadowRadius: 0, elevation: 4 }}>
              <OutlinedText size={23} style={{ letterSpacing: 3 }}>{todo || !cur ? "開始作業" : "看這堂成果"}</OutlinedText>
              {cur ? <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800", marginTop: -2 }}>{todo ? `${cur.title}・${todo.name}` : `${cur.title}已全部完成`}</Text> : null}
            </View>
          </Animated.View>
        </Pressable>
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title={cur ? `${cur.title}・${left || "沒有截止時間"}` : undefined}>
        {cur?.items.length ? (
          cur.items.map((i, k) => (
            <Pressable
              key={i.id}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                router.push(`/item/${i.id}`);
              }}
              style={[chip, { flexDirection: "row", alignItems: "center", gap: 10, padding: 10 }]}
            >
              <View style={{ width: 34, alignItems: "center" }}>
                <Crop state={(i.my?.status ?? "none") as CropState} size={30} delay={k * 80} />
              </View>
              <T bold style={{ flex: 1 }}>{i.name}</T>
              <StatusChip status={i.my?.status ?? "none"} points={i.my?.points} late={i.my?.late} />
            </Pressable>
          ))
        ) : (
          <T muted>這堂還沒有作業項目。</T>
        )}
      </Sheet>
    </View>
  );
}
