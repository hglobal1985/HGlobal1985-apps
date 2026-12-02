/**
 * 「美國總部亞達城」風格的學員首頁（杜杜龍 2026-12-02）：空拍廣場。
 * - 上方是交誼廳（點它進交誼廳：任務、商店、圖鑑、排行、展覽館、國旗…所有原本的功能都在裡面）。
 * - 中間是石牆圓花壇＋不鏽鋼地球；花壇依堂數自動切成 N 塊扇形（3 堂、6 堂、9 堂…都會自動排），每塊＝一堂；點花圃選那一堂並列出作業。
 * - 沒有底部選單：左上角頭像＝「我的」，右上「老師回覆」＝通知，「開始作業」直接去這堂第一個還沒完成的作業。
 * - 到處都會動：雲飄、蝴蝶飛、地球與噴水池閃光、小雞跳跳會走到你選的那一堂、目前這堂的花圃一閃一閃、按鈕彈簧與搖一搖。
 * 只有「美國總部亞達城」風格（theme = ada）的學員會看到；老師、管理員仍用一般頁面。
 */
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, Platform, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";
import { ScopedSvgXml } from "./svg-ids";
import type { ActivityView, ItemCard } from "@homework/contract";
import { StatusChip } from "@/features/items";
import { dueText, leftText } from "@/format";
import { afterSheetClose } from "@/lib/sheet-back";
import { hallHref, useFullBleed } from "./ada-dock";
import { Sheet, T } from "@/kit";
import { useData, useSession } from "@/state/session";
import { COSMETICS, type DecoLayout, type Wallet } from "@homework/contract";
import { api } from "@/api/client";
import { DecoLayer, defaultSpots } from "./ada-decos";
import { GardenPets, type PetKind } from "./ada-pets";
import { TW_MARKET } from "./ada-flag-tw";
import { WavingFlag } from "./ada-flag-wave";
import { butterflyXml, cloudSoftXml, globeSvg, GLOBE, HALL, HALL_VIEW, PLANTER, planterPoint, plazaXml, POLE, SIGN, VIEW_H, VIEW_W, wedgesOf } from "./ada-art";
import { useReduceMotion } from "./anim";
import { Hop, StarsRow, Twinkle, useWiggle } from "./fx";
import { AdaTopBar, chip, INK, OutlinedText } from "./ada-topbar";
import { Crop, type CropState } from "./ui";

const AnimatedPath = Animated.createAnimatedComponent(Path);
/** 交誼廳的大門（拱形木門、石框、金色門把、門上小窗透出光）。 */
const doorXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 72 104"><path d="M4 102V36a32 32 0 0 1 64 0v66z" fill="#d9ccb0" stroke="#4a3a5a" stroke-width="4" stroke-linejoin="round"/><path d="M12 102V38a24 24 0 0 1 48 0v64z" fill="#a9682f" stroke="#4a3a5a" stroke-width="3.5" stroke-linejoin="round"/><path d="M36 14V102" stroke="#4a3a5a" stroke-width="3"/><path d="M17 40a19 19 0 0 1 36 0z" fill="#ffe9a8" stroke="#4a3a5a" stroke-width="3"/><rect x="18" y="52" width="14" height="20" rx="2" fill="#c0803f" stroke="#4a3a5a" stroke-width="2.5"/><rect x="40" y="52" width="14" height="20" rx="2" fill="#c0803f" stroke="#4a3a5a" stroke-width="2.5"/><circle cx="31" cy="80" r="3.4" fill="#ffd23f" stroke="#4a3a5a" stroke-width="2"/><circle cx="41" cy="80" r="3.4" fill="#ffd23f" stroke="#4a3a5a" stroke-width="2"/><rect x="0" y="100" width="72" height="4" rx="1" fill="#8a7a62" stroke="#4a3a5a" stroke-width="2"/></svg>`;


type Row = { id: string; title: string; items: ItemCard[]; states: CropState[]; ratio: number; stars: number; pts: number; dueAt: string | null };

/** 蝴蝶：繞著花壇慢慢飛。 */
const BUTTERFLY_SAY = ["拍拍翅膀～", "花園好香！", "來追我呀！", "今天心情好好", "找到花蜜了！", "別抓我～"];
function Butterfly({ w }: { w: number }) {
  const v = useRef(new Animated.Value(0)).current;
  const [say, setSay] = useState("");
  const sayTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(sayTimer.current), []);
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
      pointerEvents="box-none"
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
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="蝴蝶，點一下互動"
        hitSlop={14}
        onPress={() => {
          setSay(BUTTERFLY_SAY[Math.floor(Math.random() * BUTTERFLY_SAY.length)]!);
          clearTimeout(sayTimer.current);
          sayTimer.current = setTimeout(() => setSay(""), 1600);
        }}
      >
        <Hop height={4} pause={0}>
          <ScopedSvgXml xml={butterflyXml} width={26} height={21} />
        </Hop>
        {say ? (
          <View pointerEvents="none" style={{ position: "absolute", left: -22, top: -30, minWidth: 80, alignItems: "center" }}>
            <View style={{ backgroundColor: "#fffdf0", borderWidth: 2.5, borderColor: INK, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 1 }}>
              <Text style={{ fontSize: 13, fontWeight: "900", color: INK }}>{say}</Text>
            </View>
          </View>
        ) : null}
      </Pressable>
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
    // 雲：模糊＋淡化（杜杜龍 2026-12-02）；網頁加 CSS 模糊，手機靠羽化的白邊
    <Animated.View pointerEvents="none" style={[{ position: "absolute", left: x, top: y, opacity: 0.55, transform: [{ translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, 46] }) }] }, (Platform.OS === "web" ? { filter: "blur(1.6px)" } : null) as object]}>
      <ScopedSvgXml xml={cloudSoftXml} width={w * 1.4} height={w * 0.87} />
    </Animated.View>
  );
}

/** 會轉的地球：每 0.11 秒轉 6 度，約 6.6 秒轉一整圈（360 度）；只重畫地球這一小塊。 */
function SpinningGlobe({ s }: { s: number }) {
  const reduce = useReduceMotion();
  const [lon, setLon] = useState(-72);
  // 只有這一頁在最上層時才轉：頁面被別頁蓋住（例如進了交誼廳）還繼續每 0.11 秒更新狀態，會一直打斷新頁面的繪製，
  // 新頁面（國旗很多）永遠畫不出來——這是「進不了交誼廳」的真正原因之一
  useFocusEffect(
    useCallback(() => {
      if (reduce) return;
      const id = setInterval(() => setLon((l) => l + 6), 110);
      return () => clearInterval(id);
    }, [reduce]),
  );
  const xml = useMemo(() => globeSvg(GLOBE.cx, GLOBE.cy, GLOBE.r, lon), [lon]);
  const box = (GLOBE.r * 2 + 12) * s;
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: (GLOBE.cx - GLOBE.r - 6) * s, top: (GLOBE.cy - GLOBE.r - 6) * s }}>
      <ScopedSvgXml xml={xml} width={box} height={box} />
    </View>
  );
}

/**
 * 首頁外殼：只有這一頁在最上層時才真的畫場景。被別頁蓋住（例如進了交誼廳）時整個場景卸掉——
 * 場景裡有幾十個持續跑的動畫，繼續留著會一直打斷新頁面的繪製，新頁面（國旗很多）永遠畫不出來，看起來就是「進不去」。
 */
/** guest：看別人的花園（唯讀：用他的小動物與裝飾、沒有開始作業鈕、不能進交誼廳，也不顯示分數）。 */
export type HomeGuest = { memberId: string; name: string; avatarUrl: string | null; level: number; into: number; need: number; rank: string | null; /** 他的國家代碼（旗桿國旗；沒有＝台灣）。 */ country?: string | null; pets: string[]; decos: string[] };
export function AdaHome({ v, guest }: { v: ActivityView; guest?: HomeGuest }) {
  const [focused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  return focused ? <AdaHomeScene v={v} guest={guest} /> : <View style={{ flex: 1, backgroundColor: "#9ad7ff" }} />;
}

function AdaHomeScene({ v, guest }: { v: ActivityView; guest?: HomeGuest }) {
  // 外觀商店買的小動物與裝飾：直接出現在大花園（有裝備的優先；以前買了沒裝備的也會顯示）
  const wallet = useData<Wallet>("/farm/wallet").data;
  // 旗桿上的國旗＝本人的國家（會員編號開頭的 ISO 兩碼，與交誼廳第一支國旗一致；杜杜龍 2026-12-02）。
  // 61 國的旗圖資料很大，只有不是台灣時才動態載入，首頁啟動不用多下載。參觀別人的花園用他的國家（後端向中央查，查不到用台灣旗）。
  const { me } = useSession();
  const country = (guest ? (guest.country ?? "TW") : (me?.country ?? "TW")).toUpperCase();
  const [market, setMarket] = useState(TW_MARKET);
  useEffect(() => {
    if (!country || country === "TW") {
      setMarket(TW_MARKET);
      return;
    }
    let alive = true;
    void import("./ada-flag-data").then((m) => {
      const found = m.AMWAY_MARKETS.find((x) => x.code === country);
      if (alive && found) setMarket(found);
    });
    return () => {
      alive = false;
    };
  }, [country]);
  // 買過的全部小動物與裝飾，自動套用在所有課程的中央花園（不需要另外裝備；杜杜龍 2026-12-02）
  const owned: string[] = guest ? [...guest.pets, ...guest.decos] : wallet?.owned ?? [];
  const ART_PETS: Record<string, string> = { pet_cat: "cat", pet_bunny: "bunny", pet_dog: "dog" };
  const pets: PetKind[] = ["chick", ...COSMETICS.filter((c) => c.kind === "pet" && owned.includes(c.id)).map((c): PetKind => ART_PETS[c.id] ?? `emoji:${c.emoji}`)].slice(0, 12);
  const decos = COSMETICS.filter((c) => c.kind === "deco" && owned.includes(c.id));
  // 擺設的最後配置（跨課程通用；參觀別人時用他的）
  const layoutD = useData<DecoLayout>(guest ? `/activities/${v.activity.id}/garden/${guest.memberId}/layout` : "/farm/layout");
  const insets = useSafeAreaInsets();
  // 首頁只有一頁、不能上下滑：可用空間量出來，廣場等比例縮到剛好放得進去（不被下方按鈕遮住）
  useFullBleed();
  // 整個畫面都是場景（滿版）：場景依螢幕寬度放大到填滿、靠上對齊，下方多出來的草地被切掉或由底部資訊列蓋住；
  // 頭像、金幣、星星、標題與「開始作業」都是浮在場景上的，不占版面
  const [area, setArea] = useState({ w: 390, h: 780 });
  const onArea = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    const h = Math.floor(e.nativeEvent.layout.height);
    if (w > 50 && h > 50) setArea({ w, h }); // 頁面被蓋住（隱藏）時量到 0，不要跟著縮成 0 或負數
  };
  const s = Math.max(0.5, area.w / VIEW_W, (area.h - 40) / VIEW_H);
  const W = Math.round(VIEW_W * s);
  const offX = Math.round((area.w - W) / 2);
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
  const xml = useMemo(() => plazaXml(rows.map((r) => r.states)), [rows]);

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

  // 首頁畫好、停一下之後，先在背景把「交誼廳」的程式檔載好：第一次點進去就不會因為還在下載而整頁空白（第二次才出現的老毛病）
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const t = setTimeout(() => {
      try {
        router.prefetch(hallHref(v.activity.id));
      } catch {
        /* 預先載入失敗不影響使用 */
      }
    }, 1200);
    return () => clearTimeout(t);
  }, [v.activity.id]);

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
    if (!guest) setOpen(true);
  };
  const plazaH = Math.round(VIEW_H * s);
  const left = cur ? leftText(cur.dueAt) : "";

  const lb = Math.min(1.12, Math.max(0.85, s)); // 堂名牌的字大小跟著場景放大一點，但不要太大
  return (
    <View style={{ flex: 1, backgroundColor: "#9ad7ff", overflow: "hidden" }} onLayout={onArea}>
      {/* 場景 */}
      <View style={{ position: "absolute", left: offX, top: 40, width: W, height: plazaH }}>
        <ScopedSvgXml xml={xml} width={W} height={plazaH} />
        <Cloud x={W * 0.04} y={W * 0.1} w={64} ms={9000} />
        <Cloud x={W * 0.6} y={W * 0.16} w={52} ms={12000} delay={1500} />
        {/* 花圃點擊區＋目前這堂的閃爍輪廓 */}
        <Svg width={W} height={plazaH} viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} style={{ position: "absolute", left: 0, top: 0 }}>
          {wedges.map((w, i) => (
            <Path key={rows[i]?.id ?? i} d={w.hit} fill="#000" fillOpacity={0.001} onPress={() => rows[i] && pick(rows[i].id)} />
          ))}
          {wedges[idx] ? <AnimatedPath d={wedges[idx].d} fill="none" stroke="#ff6f91" strokeWidth={5} strokeDasharray="9 6" strokeOpacity={pulse} /> : null}
        </Svg>
        {/* 進入交誼廳：一道大門放在建築左側（不被地球與國旗擋住），門底貼在地平線上；門加標題的整體高度不超過三樓（牆面加屋簷，HALL_VIEW.h3＋roof，杜杜龍 2026-12-02）；只有點門或標題才會進去，點建築本身沒有反應。參觀別人的花園時不顯示 */}
        {guest ? null : (
          <View style={{ position: "absolute", left: Math.max(2 - offX, W * 0.13 - 52), top: (HALL.y + HALL.h2) * s - (HALL_VIEW.h3 + HALL_VIEW.roof) * s, width: 104, height: (HALL_VIEW.h3 + HALL_VIEW.roof) * s, justifyContent: "flex-end", alignItems: "center" }}>
            <Pressable accessibilityRole="button" accessibilityLabel="進入交誼廳" onPress={() => router.push(hallHref(v.activity.id))} hitSlop={10} style={{ alignItems: "center" }}>
              <View style={{ backgroundColor: "#ffd23f", borderWidth: 2.5, borderColor: INK, borderRadius: 10, paddingHorizontal: 7 }}>
                <Text style={{ fontSize: 12, fontWeight: "900", color: INK, lineHeight: 16 }}>進入交誼廳</Text>
              </View>
              <ScopedSvgXml xml={doorXml} width={(HALL_VIEW.h3 + HALL_VIEW.roof) * s * 0.68 * 0.69} height={(HALL_VIEW.h3 + HALL_VIEW.roof) * s * 0.68} />
            </Pressable>
          </View>
        )}
        {/* 堂名牌 */}
        {wedges.map((w, i) => {
          const r = rows[i];
          if (!r) return null;
          const on = i === idx;
          const compact = n >= 10;
          // 堂名牌放在花壇外圈（杜杜龍 2026-12-02：不要遮住土地）；兩側超出畫面時往內縮
          const [lx, ly] = planterPoint(1.14, w.mid);
          const bw = 84 * lb;
          const left = Math.min(area.w - offX - bw - 2, Math.max(2 - offX, lx * s - bw / 2)); // 以螢幕邊界為準（場景比螢幕寬時兩側會被裁掉）
          return (
            <Pressable
              key={r.id}
              accessibilityRole="button"
              accessibilityLabel={`${r.title}，${r.stars} 顆星`}
              accessibilityState={{ selected: on }}
              onPress={() => pick(r.id)}
              style={{ position: "absolute", left, top: ly * s - 14 * lb, width: bw, alignItems: "center" }}
            >
              <View style={{ backgroundColor: on ? "#ff6f91" : "#fff2b8", borderWidth: 2.5, borderColor: on ? "#b8345a" : INK, borderTopLeftRadius: 12, borderTopRightRadius: 6, borderBottomRightRadius: 12, borderBottomLeftRadius: 6, paddingHorizontal: compact ? 6 : 8 }}>
                <Text style={{ fontSize: (n > 8 ? 10 : 11.5) * lb, fontWeight: "900", color: on ? "#fff" : INK }}>{compact ? String(i + 1) : r.title}</Text>
              </View>
              {compact ? null : <StarsRow stars={r.stars} size={(n > 6 ? 9 : 11) * lb} />}
            </Pressable>
          );
        })}
        {/* 地球（會轉）、閃光、石牌文字、旗桿上的台灣國旗、蝴蝶、小雞 */}
        <SpinningGlobe s={s} />
        <Twinkle size={16} color="#ffffff" delay={0} style={{ left: (GLOBE.cx - 30) * s, top: (GLOBE.cy - 36) * s }} />
        <Twinkle size={12} color="#ffffff" delay={900} style={{ left: (GLOBE.cx + 22) * s, top: (GLOBE.cy - 4) * s }} />
        <Twinkle size={12} color="#9fd0e6" delay={400} style={{ left: (PLANTER.cx - 12) * s, top: (PLANTER.cy - 12) * s }} />
        <Twinkle size={10} color="#9fd0e6" delay={1300} style={{ left: (PLANTER.cx + 9) * s, top: (PLANTER.cy + 2) * s }} />
        <View pointerEvents="none" style={{ position: "absolute", left: SIGN.x * s, top: (SIGN.y + 9) * s, width: SIGN.w * s, height: (SIGN.h - 18) * s, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontFamily: Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }), fontSize: 13 * s, letterSpacing: 3 * s, fontWeight: "600", color: "#7a6e58", textShadowColor: "#fffdf0", textShadowOffset: { width: 1, height: 1 }, textShadowRadius: 0 }}>AMWAY</Text>
        </View>
        <View pointerEvents="none" style={{ position: "absolute", left: (POLE.x + 2) * s, top: (POLE.top - 2) * s }}>
          <WavingFlag soft market={market} width={Math.round(72 * s)} phase={2} />
        </View>
        <Butterfly w={W} />
        <GardenPets pets={pets} width={W} minY={Math.round((GLOBE.cy + GLOBE.r + 58) * s)} maxY={Math.round((PLANTER.cy + PLANTER.ry + 36) * s)} />
      </View>
      {/* 商店買的擺設：點一下互動、拖曳移動、＋－放大；位置大小記在伺服器、所有課程通用（參觀別人時只看） */}
      <DecoLayer
        items={decos}
        layout={layoutD.data ?? {}}
        area={area}
        defaults={defaultSpots(decos, { offX, W, s, skyTop: (HALL.y + 6) * s, lawnTop: (PLANTER.cy + PLANTER.ry + 30) * s })}
        editable={!guest}
        onSave={(id, p) => {
          layoutD.set({ ...(layoutD.data ?? {}), [id]: p });
          void api("PUT", "/farm/layout", { id, x: p.x, y: p.y, s: p.s }).catch(() => undefined);
        }}
      />
      {/* 頂端工具列（首頁與交誼廳共用元件） */}
      <AdaTopBar
        showTitle={!guest}
        title={v.activity.title}
        who={guest ? { name: guest.name, avatarUrl: guest.avatarUrl, level: guest.level, into: guest.into, need: guest.need, rank: guest.rank } : undefined}
        sub={
          cur ? (
            // 目前這堂的資訊：只有文字、沒有底框，放在大標題下方（杜杜龍 2026-12-02）
            <Text style={{ marginTop: 2, fontSize: 13, fontWeight: "900", color: INK, textAlign: "center", textShadowColor: "rgba(255,255,255,.9)", textShadowRadius: 3, textShadowOffset: { width: 0, height: 0 } }}>
              {`${cur.title}　${left || (cur.dueAt ? dueText(cur.dueAt) : "沒有截止時間")}　${guest ? "" : `本${v.activity.periodUnit === "個月" ? "月" : v.activity.periodUnit} ${cur.pts} 分　`}${"★".repeat(cur.stars)}${"☆".repeat(3 - cur.stars)}`}
            </Text>
          ) : null
        }
      />
      {/* 底部：目前這堂的資訊＋開始作業（浮在草地上，場景已把重要的花園留在它上方） */}
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + 10, alignItems: "center", gap: 6 }}>
        {guest ? null : <Pressable accessibilityRole="button" accessibilityLabel="開始交作業" onPress={start} onPressIn={() => spring(0.93)} onPressOut={() => spring(1)} style={{ width: Math.min(area.w - 80, 340) }}>
          <Animated.View style={[{ transform: [{ scale: press }] }, wiggle]}>
            <View style={{ height: 54, backgroundColor: "#ff6f91", borderWidth: 4, borderColor: "#b8345a", borderTopLeftRadius: 28, borderTopRightRadius: 12, borderBottomRightRadius: 26, borderBottomLeftRadius: 12, alignItems: "center", justifyContent: "center", shadowColor: "#b8345a", shadowOffset: { width: 3, height: 5 }, shadowOpacity: 0.45, shadowRadius: 0, elevation: 4 }}>
              <OutlinedText size={23} style={{ letterSpacing: 3 }}>{todo || !cur ? "開始交作業" : "看這堂成果"}</OutlinedText>
              {cur ? <Text style={{ color: "#fff", fontSize: 12, fontWeight: "800", marginTop: -2 }}>{todo ? `${cur.title}・${todo.name}` : `${cur.title}已全部完成`}</Text> : null}
            </View>
          </Animated.View>
        </Pressable>}
      </View>
      <Sheet open={open} onClose={() => setOpen(false)} title={cur ? `${cur.title}・${left || "沒有截止時間"}` : undefined}>
        {cur?.items.length ? (
          cur.items.map((i, k) => (
            <Pressable
              key={i.id}
              accessibilityRole="button"
              onPress={() => {
                setOpen(false);
                afterSheetClose(() => router.push(`/item/${i.id}`)); // 先等面板退掉自己的瀏覽紀錄再前往，否則會被退回來（點了沒反應）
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
