/**
 * 交誼廳內部（美國總部亞達城風格；杜杜龍 2026-12-02 給的照片）：金色大理石牆，一排玻璃展板，
 * 板上寫著 FREEDOM、FAMILY、HOPE、REWARD，每片板底下有兩盞聚光燈，往上打出青綠色與淡紫色的光束。
 * 光束會慢慢明暗呼吸、光點閃爍；使用者開了「減少動態效果」就靜止。
 */
import { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Platform, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { useReduceMotion } from "./anim";
import { Twinkle } from "./fx";
import { CoinBadge } from "./ui";

const INK = "#4a3a5a";
const W0 = 390;
/** 玻璃展板：x、y、寬、高（越右邊越近、越大，照照片的透視）與上面的字。 */
const PANELS: { x: number; y: number; w: number; h: number; word: string; size: number }[] = [
  { x: 20, y: 74, w: 64, h: 112, word: "FREEDOM", size: 8 },
  { x: 104, y: 66, w: 72, h: 124, word: "FAMILY", size: 9.5 },
  { x: 198, y: 54, w: 82, h: 138, word: "HOPE", size: 12 },
  { x: 298, y: 34, w: 90, h: 158, word: "REWARD", size: 14 },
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

/** 光束（青綠、淡紫）：從每片板底下的燈往上打，越往上越淡。 */
const beamXml = (color: string, side: 0 | 1, H0: number, dy: number) => {
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W0} ${H0}"><defs><linearGradient id="b${side}" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="${color}" stop-opacity=".62"/><stop offset="1" stop-color="${color}" stop-opacity=".04"/></linearGradient></defs>`;
  PANELS.forEach((p) => {
    const lx = p.x + p.w * (side ? 0.72 : 0.28);
    const ly = p.y + dy + p.h - 8;
    const top = p.y + dy + 12;
    const spread = p.w * 0.34;
    const lean = side ? 8 : -8;
    g += `<path d="M${lx - 4} ${ly}L${lx + lean - spread} ${top}L${lx + lean + spread} ${top}L${lx + 4} ${ly}z" fill="url(#b${side})"/>`;
  });
  return g + "</svg>";
};

function Beam({ xml, w, h, delay }: { xml: string; w: number; h: number; delay: number }) {
  const v = useRef(new Animated.Value(0.7)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce) return;
    const a = Animated.loop(Animated.sequence([Animated.delay(delay), Animated.timing(v, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }), Animated.timing(v, { toValue: 0.45, duration: 1900, easing: Easing.inOut(Easing.sin), useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [v, delay, reduce]);
  return (
    <Animated.View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, opacity: v }}>
      <SvgXml xml={xml} width={w} height={h} />
    </Animated.View>
  );
}

/** 交誼廳整面場景：寬 width、高 height（牆面與地板依高度伸縮，展板固定在地板上方）。 */
export function HallInterior({ width, height, coins, top = 8, zoom }: { width: number; height: number; coins?: number; top?: number; zoom?: Animated.Value }) {
  const s = width / W0;
  const H0 = height / s;
  const dy = Math.max(-30, Math.min(160, H0 * 0.27 - 186));
  const serif = useMemo(() => Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }), []);
  const wall = useMemo(() => wallXml(H0, dy), [H0, dy]);
  const teal = useMemo(() => beamXml("#5fe3c4", 0, H0, dy), [H0, dy]);
  const lav = useMemo(() => beamXml("#b6a2ff", 1, H0, dy), [H0, dy]);
  return (
    <View style={{ width, height, overflow: "hidden", backgroundColor: "#b98f3a" }}>
      {/* 牆、展板、光束、字一起：國旗前進時整體微微放大（最多 6%）、後退時縮回，營造景深；金幣不跟著動 */}
      <Animated.View style={[{ width, height }, zoom ? ({ transform: [{ scale: zoom.interpolate({ inputRange: [0, 1], outputRange: [1, 1.06] }) }], transformOrigin: "50% 27%" } as object) : null]}>
      <SvgXml xml={wall} width={width} height={height} />
      <Beam xml={teal} w={width} h={height} delay={0} />
      <Beam xml={lav} w={width} h={height} delay={800} />
      {PANELS.map((p, i) => (
        <View key={p.word} pointerEvents="none" style={{ position: "absolute", left: p.x * s, top: (p.y + dy + p.h * 0.28) * s, width: p.w * s, alignItems: "center" }}>
          <Text style={{ fontFamily: serif, fontSize: p.size * s, letterSpacing: p.size * 0.12 * s, color: "#fffdf0", fontWeight: "600", textShadowColor: "rgba(0,0,0,.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}>{p.word}</Text>
          <Twinkle size={9 * s + 5} color="#fff6c8" delay={i * 600} style={{ position: "relative", marginTop: 4 }} />
        </View>
      ))}
      </Animated.View>
      {coins !== undefined ? (
        <View style={{ position: "absolute", left: 10, top }}>
          <CoinBadge value={coins} />
        </View>
      ) : null}
    </View>
  );
}
