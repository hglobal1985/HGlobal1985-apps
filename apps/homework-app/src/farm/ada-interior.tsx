/**
 * 交誼廳內部（美國總部亞達城風格；杜杜龍 2026-12-02 給的照片）：金色大理石牆，一排玻璃展板，
 * 板上寫著 FREEDOM、FAMILY、HOPE、REWARD，每片板底下有兩盞聚光燈。
 * 燈一開始是關的；點展板開燈並換色（四色循環）、手指拖曳改光束角度（見 Spotlights）。
 */
import * as SecureStore from "expo-secure-store";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Easing, PanResponder, Platform, Text, View } from "react-native";
import { useReduceMotion } from "./anim";
import Svg, { Defs, LinearGradient, Path, Stop, SvgXml } from "react-native-svg";
import { Twinkle } from "./fx";

const INK = "#4a3a5a";
const W0 = 390;
/** 玻璃展板：x、y、寬、高（越右邊越近、越大，照照片的透視）與上面的字。 */
const PANELS: { x: number; y: number; w: number; h: number; word: string; size: number }[] = [
  // 左右各留 18 的邊（杜杜龍 2026-12-02：以前右邊貼邊、整排沒置中）
  { x: 18, y: 80, w: 60, h: 112, word: "FREEDOM", size: 7.6 },
  { x: 96, y: 68, w: 70, h: 124, word: "FAMILY", size: 9.2 },
  { x: 186, y: 54, w: 80, h: 138, word: "HOPE", size: 11.6 },
  { x: 286, y: 34, w: 86, h: 158, word: "REWARD", size: 13.4 },
];

/** 場景高度 H0（座標系寬 390）：玻璃展板底部的黑色基座在 ledge 這條線上，下面是地板；ledge 愈低，上方牆面愈高。 */
const wallXml = (H0: number, dy: number) => {
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W0} ${H0}"><defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b98f3a"/><stop offset="1" stop-color="#d9b25a"/></linearGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6a32"/><stop offset="1" stop-color="#5c4620"/></linearGradient><radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient></defs>`;
  g += `<rect width="${W0}" height="${H0}" fill="url(#wall)"/>`;
  for (let i = 0; i < 220; i += 1) {
    const x = (i * 97 + (i % 7) * 23) % W0;
    const y = (i * 53 + (i % 5) * 31) % (190 + dy);
    const dark = i % 3 !== 0;
    g += `<ellipse cx="${x}" cy="${y}" rx="${3 + (i % 5) * 1.6}" ry="${1.6 + (i % 4)}" fill="${dark ? "#7a5a1e" : "#f0d58a"}" opacity="${dark ? 0.32 : 0.34}" transform="rotate(${(i * 37) % 180} ${x} ${y})"/>`;
  }
  g += `<path d="M0 0H${W0}V22Q200 34 0 20z" fill="#8a6a28" opacity=".55"/>`;
  g += `<rect y="${190 + dy}" width="${W0}" height="${H0 - 190 - dy}" fill="url(#floor)"/>`;
  g += `<path d="M0 ${186 + dy}H${W0}V${204 + dy}H0z" fill="#2a2420" stroke="${INK}" stroke-width="2"/>`;
  for (let i = 0; i < 9; i += 1) g += `<path d="M${i * 50 - 20} ${H0}L${i * 50 + 20} ${204 + dy}" stroke="#4a3a20" stroke-width="1.2" opacity=".6"/>`;
  PANELS.forEach((p) => {
    const y = p.y + dy;
    g += `<rect x="${p.x}" y="${y}" width="${p.w}" height="${p.h}" rx="3" fill="#fff7dc" fill-opacity=".18" stroke="#fffdf0" stroke-width="2.2"/>`;
    g += `<path d="M${p.x + 5} ${y + 6}L${p.x + p.w * 0.45} ${y + 6}L${p.x + 5} ${y + p.h * 0.5}z" fill="#fff" opacity=".13"/>`;
    g += `<rect x="${p.x - 2}" y="${y + p.h - 2}" width="${p.w + 4}" height="9" fill="#7a5a28" stroke="${INK}" stroke-width="1.6"/>`;
    [0.28, 0.72].forEach((k) => {
      const lx = p.x + p.w * k;
      const ly = y + p.h - 8;
      g += `<ellipse cx="${lx}" cy="${ly + 2}" rx="13" ry="7" fill="url(#glow)"/><rect x="${lx - 4}" y="${ly - 5}" width="8" height="9" rx="2" fill="#cfd3dc" stroke="${INK}" stroke-width="1.6"/><ellipse cx="${lx}" cy="${ly - 5}" rx="4" ry="1.8" fill="#fff6c8" stroke="${INK}" stroke-width="1.2"/>`;
    });
  });
  return g + "</svg>";
};

/** 投射燈 12 種狀態（點一下換下一個，循環）：0＝關燈，1～11＝十一種顏色。 */
const BEAM_COLORS = ["", "#ff1230", "#ff7a00", "#ffee00", "#8dff00", "#00ff6a", "#00f0ff", "#0a5cff", "#6a1bff", "#e100ff", "#ff0a9c", "#ffffff"];
const LIGHT_KEY = "check.hall.lights";
const saveLights = (a: Aim[]) => {
  try {
    const v = JSON.stringify(a);
    if (Platform.OS === "web") window.localStorage.setItem(LIGHT_KEY, v);
    else void SecureStore.setItemAsync(LIGHT_KEY, v);
  } catch {
    /* 存不了就算了（下次進來回到全關） */
  }
};
const loadLights = async (): Promise<Aim[] | null> => {
  try {
    const v = Platform.OS === "web" ? window.localStorage.getItem(LIGHT_KEY) : await SecureStore.getItemAsync(LIGHT_KEY);
    const a = v ? (JSON.parse(v) as Aim[]) : null;
    return Array.isArray(a) && a.length === PANELS.length ? a.map((x) => ({ c: Math.max(0, Math.min(11, Number(x.c) || 0)), ax: Number(x.ax) || 0, ay: Number(x.ay) || 1 })) : null;
  } catch {
    return null;
  }
};
/** 每次點擊隨機換一個狀態（含關燈，但不會抽到跟現在一樣的）。 */
const randomOther = (cur: number, n: number) => (cur + 1 + Math.floor(Math.random() * (n - 1))) % n;
type Aim = { c: number; ax: number; ay: number }; // c＝顏色編號（-1＝沒開燈）、ax＝左右偏角、ay＝光束長度倍率（上下）
const AIM0: Aim = { c: 0, ax: 0, ay: 1 };

/**
 * 四大基石展板的投射燈（杜杜龍 2026-12-02）：一開始不開燈；點展板＝換下一個狀態（關燈＋11 色，共 12 種循環）；
 * 手指在展板上拖曳＝改變兩盞燈的角度（左右拖＝左右偏，上下拖＝光束往上拉長／縮短）。
 * 亮著的燈會慢慢呼吸（明暗起伏），但不會自己關掉；顏色與角度記住最後的設定。
 */
function Spotlights({ s, dy, width, height, zr }: { s: number; dy: number; width: number; height: number; zr: React.MutableRefObject<number> }) {
  const [aims, setAims] = useState<Aim[]>(() => PANELS.map(() => AIM0));
  const set = useCallback((i: number, f: (a: Aim) => Aim) => setAims((cur) => cur.map((a, k) => (k === i ? f(a) : a))), []);
  const loaded = useRef(false);
  useEffect(() => {
    void loadLights().then((a) => {
      if (a) setAims(a);
      loaded.current = true;
    });
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    const t = setTimeout(() => saveLights(aims), 500); // 拖曳時不要每一格都寫入儲存空間（會卡）
    return () => clearTimeout(t);
  }, [aims]);
  // 呼吸：明暗慢慢起伏（只改亮度，不會關燈）
  const breathe = useRef(new Animated.Value(1)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.timing(breathe, { toValue: 0.25, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(breathe, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [breathe, reduce]);
  return (
    <View style={{ position: "absolute", left: 0, top: 0, width, height }} pointerEvents="box-none">
      <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height, opacity: breathe }}>
      <Svg width={width} height={height} viewBox={`0 0 ${W0} ${height / s}`} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
        <Defs>
          {PANELS.map((_, i) => (
            <LinearGradient key={i} id={`sp${i}`} x1="0" y1="1" x2="0" y2="0">
              <Stop offset="0" stopColor={BEAM_COLORS[aims[i].c] || "#fff"} stopOpacity={0.95} />
              <Stop offset="1" stopColor={BEAM_COLORS[aims[i].c] || "#fff"} stopOpacity={0.12} />
            </LinearGradient>
          ))}
        </Defs>
        {PANELS.map((p, i) => {
          const a = aims[i];
          if (a.c === 0) return null;
          const ly = p.y + dy + p.h - 8;
          const len = (p.h - 20) * a.ay;
          return [0.28, 0.72].map((k) => {
            const lx = p.x + p.w * k;
            const spread = p.w * 0.2 + len * 0.16;
            const tx = lx + a.ax * (len / (p.h - 20)); // 偏角：越長偏越多
            return <Path key={k} d={`M${lx - 4} ${ly}L${tx - spread} ${ly - len}L${tx + spread} ${ly - len}L${lx + 4} ${ly}z`} fill={`url(#sp${i})`} />;
          });
        })}
      </Svg>
      </Animated.View>
      {PANELS.map((p, i) => (
        <PanelTouch key={p.word} s={s} zr={zr} x={p.x} y={p.y + dy} w={p.w} h={p.h} word={p.word} aim={aims[i]} onAim={(f) => set(i, f)} />
      ))}
    </View>
  );
}

/**
 * 單片展板的觸控區：點一下換色；手指拖曳＝光束的「頂端」跟著手指 1:1 移動（杜杜龍 2026-12-02：以前很難控制）。
 * 觸控範圍比展板大（左右各多 8、上方多 30，光束拉長時也抓得到）；移動超過 4 像素才算拖曳；燈是關的時候一拖就自動開燈；
 * 國旗前進時整個場景會放大（zr），拖曳距離要除以放大倍率，手指才對得準。
 */
function PanelTouch({ s, zr, x, y, w, h, word, aim, onAim }: { s: number; zr: React.MutableRefObject<number>; x: number; y: number; w: number; h: number; word: string; aim: Aim; onAim: (f: (a: Aim) => Aim) => void }) {
  const cur = useRef(aim);
  cur.current = aim;
  const down = useRef({ x: 0, y: 0 }); // 按下去的位置（觸控區內的畫面像素）
  const dragged = useRef(false);
  const L = h - 20;
  const PAD_X = 12;
  const PAD_TOP = 44;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false, // 拖到一半不被別的手勢（上下頁、下拉重新整理）搶走
        onPanResponderGrant: (e) => {
          dragged.current = false;
          down.current = { x: e.nativeEvent.locationX, y: e.nativeEvent.locationY };
        },
        onPanResponderMove: (_, g) => {
          if (!dragged.current && Math.abs(g.dx) < 3 && Math.abs(g.dy) < 3) return;
          const first = !dragged.current;
          dragged.current = true;
          // 光束的頂端直接對準手指（絕對位置，不是相對移動）：手指在哪、光就照到哪
          const k = s * (zr.current || 1);
          const bx = x - PAD_X + (down.current.x + g.dx) / k; // 手指在場景座標的位置
          const by = y - PAD_TOP + (down.current.y + g.dy) / k;
          const baseX = x + w / 2;
          const baseY = y + h - 8;
          const ay = Math.max(0.35, Math.min(1.45, (baseY - by) / L));
          const ax = Math.max(-70, Math.min(70, (bx - baseX) / ay));
          onAim((a) => ({ c: a.c === 0 && first ? 1 + Math.floor(Math.random() * (BEAM_COLORS.length - 1)) : a.c, ax, ay }));
        },
        onPanResponderRelease: () => {
          if (!dragged.current) onAim((a) => ({ ...a, c: randomOther(a.c, BEAM_COLORS.length) }));
        },
      }),
    [L, h, onAim, s, w, x, y, zr],
  );
  return (
    <View
      {...pan.panHandlers}
      accessibilityRole="button"
      accessibilityLabel={`${word}展板投射燈：點一下換顏色，拖曳讓光照到手指的位置`}
      {...(Platform.OS === "web" ? { dataSet: { noPullRefresh: "" } } : {})}
      style={[{ position: "absolute", left: (x - PAD_X) * s, top: (y - PAD_TOP) * s, width: (w + PAD_X * 2) * s, height: (h + PAD_TOP) * s }, (Platform.OS === "web" ? { touchAction: "none", cursor: "grab", userSelect: "none" } : null) as object]}
    />
  );
}

/** 交誼廳整面場景：寬 width、高 height（牆面與地板依高度伸縮，展板固定在地板上方）。 */
export function HallInterior({ width, height, zoom, down = 0 }: { width: number; height: number; zoom?: Animated.Value; down?: number }) {
  const s = width / W0;
  const H0 = height / s;
  const dy = Math.max(-30, Math.min(200, H0 * 0.27 - 186 + down / s)); // down：把整組四大基石展板再往下移的像素
  const serif = useMemo(() => Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }), []);
  const wall = useMemo(() => wallXml(H0, dy), [H0, dy]);
  const zr = useRef(1); // 目前的放大倍率（拖曳光束時換算用）
  useEffect(() => {
    if (!zoom) return;
    const id = zoom.addListener(({ value }) => {
      zr.current = value;
    });
    return () => zoom.removeListener(id);
  }, [zoom]);
  return (
    <View style={{ width, height, overflow: "hidden", backgroundColor: "#b98f3a" }}>
      {/* 牆、展板、光束、字一起：國旗前進時整體微微放大（最多 6%）、後退時縮回，營造景深；金幣不跟著動 */}
      <Animated.View style={[{ width, height }, zoom ? ({ transform: [{ scale: zoom }], transformOrigin: `50% ${Math.round(height * 0.27 + down)}px` } as object) : null]}>
      <SvgXml xml={wall} width={width} height={height} />
      <Spotlights s={s} dy={dy} width={width} height={height} zr={zr} />
      {PANELS.map((p, i) => (
        <View key={p.word} pointerEvents="none" style={{ position: "absolute", left: p.x * s, top: (p.y + dy + p.h * 0.28) * s, width: p.w * s, alignItems: "center" }}>
          <Text style={{ fontFamily: serif, fontSize: p.size * s, letterSpacing: p.size * 0.12 * s, color: "#fffdf0", fontWeight: "600", textShadowColor: "rgba(0,0,0,.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}>{p.word}</Text>
          <Twinkle size={9 * s + 5} color="#fff6c8" delay={i * 600} style={{ position: "relative", marginTop: 4 }} />
        </View>
      ))}
      </Animated.View>
    </View>
  );
}
