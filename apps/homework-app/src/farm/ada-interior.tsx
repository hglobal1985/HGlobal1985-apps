/**
 * 交誼廳內部（美國總部亞達城風格；杜杜龍 2026-12-02 給的照片）：金色大理石牆，一排玻璃展板，
 * 板上寫著 FREEDOM、FAMILY、HOPE、REWARD，每片板底下有兩盞聚光燈。
 * 燈一開始是關的；點展板開燈並換色、拖曳光束頂端的把手改角度（見 ada-lights.tsx）。
 */
import { useEffect, useMemo, useRef } from "react";
import { Animated, Platform, Text, View } from "react-native";
import { Spotlights } from "./ada-lights";
import { PANELS, W0, WIDE_H0, WIDE_LEDGE, widePanels, type Panel } from "./ada-panels";
import { Twinkle } from "./fx";
import { ScopedSvgXml } from "./svg-ids";
import { INK } from "./util";



/** 場景高度 H0（座標系寬 390）：玻璃展板底部的黑色基座在 ledge 這條線上，下面是地板；ledge 愈低，上方牆面愈高。 */
const wallXml = (H0: number, dy: number, vw: number, panels: Panel[]) => {
  let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${vw} ${H0}"><defs><linearGradient id="wall" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b98f3a"/><stop offset="1" stop-color="#d9b25a"/></linearGradient><linearGradient id="floor" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a6a32"/><stop offset="1" stop-color="#5c4620"/></linearGradient><radialGradient id="glow" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffd98a" stop-opacity=".9"/><stop offset="1" stop-color="#ffd98a" stop-opacity="0"/></radialGradient></defs>`;
  g += `<rect width="${vw}" height="${H0}" fill="url(#wall)"/>`;
  for (let i = 0; i < Math.round((220 * vw) / W0); i += 1) {
    const x = (i * 97 + (i % 7) * 23) % vw;
    const y = (i * 53 + (i % 5) * 31) % (190 + dy);
    const dark = i % 3 !== 0;
    g += `<ellipse cx="${x}" cy="${y}" rx="${3 + (i % 5) * 1.6}" ry="${1.6 + (i % 4)}" fill="${dark ? "#7a5a1e" : "#f0d58a"}" opacity="${dark ? 0.32 : 0.34}" transform="rotate(${(i * 37) % 180} ${x} ${y})"/>`;
  }
  g += `<path d="M0 0H${vw}V22Q${vw / 2} 34 0 20z" fill="#8a6a28" opacity=".55"/>`;
  g += `<rect y="${190 + dy}" width="${vw}" height="${H0 - 190 - dy}" fill="url(#floor)"/>`;
  g += `<path d="M0 ${186 + dy}H${vw}V${204 + dy}H0z" fill="#2a2420" stroke="${INK}" stroke-width="2"/>`;
  for (let i = 0; i < Math.ceil(vw / 50) + 1; i += 1) g += `<path d="M${i * 50 - 20} ${H0}L${i * 50 + 20} ${204 + dy}" stroke="#4a3a20" stroke-width="1.2" opacity=".6"/>`;
  panels.forEach((p) => {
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

/** 交誼廳整面場景：寬 width、高 height（牆面與地板依高度伸縮，展板固定在地板上方）。 */
/** wide＝橫式（寬畫面）：以高度定縮放，展板依寬度攤開、底座約在 60% 高度（上方留給國旗彩旗串）；直式完全不變。 */
/** 橫式幾何（交誼廳與國名標示共用）：reserveR＝右側高展板上方要空出的像素（彩旗串）、reserveL＝最左邊 FREEDOM 展板上方要空出的像素（選中的旗子＋國名）；展板高度依此拉高，最高 1.7 倍。 */
export function wideGeom(width: number, height: number, left: number, reserveR: number, reserveL: number) {
  const s = height / WIDE_H0;
  const vw = width / s;
  const hk = Math.max(0.8, Math.min(2.1, (WIDE_LEDGE - (reserveR + 8) / s) / 158, (WIDE_LEDGE - (reserveL + 8) / s) / 112));
  return { s, vw, hk, dy: WIDE_LEDGE - 190, panels: widePanels(vw, left / s, hk) };
}

/** 展板上的字：字寬（含字距）一定要小於展板寬度，超過就縮小。 */
const fit = (p: Panel) => Math.min(p.size, (p.w - 12) / (p.word.length * 1.0));
/** 四大基石的字一樣大（杜杜龍 2026-12-04）：取四塊裡放得下的最小字級；手機直式維持原本的遠近大小。 */
const uniformSize = (ps: Panel[]) => Math.min(...ps.map(fit));

export function HallInterior({ width, height, zoom, down = 0, wide = false, reserve = 0, reserveLeft = 0, left = 0, scale, extra = 0, minTop }: { width: number; height: number; zoom?: Animated.Value; down?: number; wide?: boolean; reserve?: number; reserveLeft?: number; left?: number; /** 直式：整個畫面的統一縮放倍率（沒給就用寬度 ÷ 390）。 */ scale?: number; /** 直式平板：展板底座往下移的場景像素，頂端不動、展板變高。 */ extra?: number; /** 直式平板：各展板（由左到右）頂端不得高於這些場景座標，形成高低層次（避開資訊卡與信箱）。 */ minTop?: number[] }) {
  const s = wide ? height / WIDE_H0 : (scale ?? width / W0);
  const vw = width / s; // 場景座標的寬度（直式＝390）
  const H0 = height / s;
  const wg = useMemo(() => (wide ? wideGeom(width, height, left, reserve, reserveLeft) : null), [wide, width, height, left, reserve, reserveLeft]);
  // 直式：視窗比 390 寬（平板）時，四大基石依寬度等比攤開（位置照比例拉開、寬度最多加寬 25%），版面和手機一樣填滿整個寬度
  const dy0 = Math.max(-30, Math.min(200, H0 * 0.27 - 186 + down / s));
  const panels = useMemo(() => {
    if (wg) return wg.panels;
    if (vw <= W0 + 0.5) return PANELS;
    const k = vw / W0;
    const ws = Math.min(k, 1.4);
    return PANELS.map((p, i) => {
      const top = Math.max(p.y + dy0, minTop && i < minTop.length ? minTop[i] : -999); // 頂端（場景座標）
      const bottom = 190 + dy0 + extra; // 底座
      return { ...p, x: vw / 2 + (p.x + p.w / 2 - W0 / 2) * k - (p.w * ws) / 2, w: p.w * ws, size: p.size * ws, y: top - dy0 - extra, h: bottom - top };
    });
  }, [wg, vw, extra, minTop, dy0]);
  const fz = (p: Panel) => (wg || vw > W0 + 0.5 ? uniform : fit(p));
  const uniform = useMemo(() => uniformSize(panels), [panels]);
  const dy = wg ? wg.dy : dy0 + extra; // down：把整組四大基石展板再往下移的像素
  const serif = useMemo(() => Platform.select({ ios: "Georgia", android: "serif", default: "Georgia, 'Times New Roman', serif" }), []);
  const wall = useMemo(() => wallXml(H0, dy, vw, panels), [H0, dy, vw, panels]);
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
      <ScopedSvgXml xml={wall} width={width} height={height} />
      <Spotlights s={s} dy={dy} width={width} height={height} zr={zr} panels={panels} vw={vw} />
      {panels.map((p, i) => (
        <View key={p.word} pointerEvents="none" style={{ position: "absolute", left: p.x * s, top: (p.y + dy + p.h * 0.28) * s, width: p.w * s, alignItems: "center" }}>
          <Text style={{ fontFamily: serif, fontSize: fz(p) * s, letterSpacing: fz(p) * 0.1 * s, color: "#fffdf0", fontWeight: "600", textShadowColor: "rgba(0,0,0,.35)", textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 2 }}>{p.word}</Text>
          <Twinkle size={9 * s + 5} color="#fff6c8" delay={i * 600} style={{ position: "relative", marginTop: 4 }} />
        </View>
      ))}
      </Animated.View>
    </View>
  );
}
