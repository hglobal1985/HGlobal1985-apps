/**
 * 後花園地圖（杜杜龍 2026-12-02）：同一份作業所有同學的花園，一整張可左右上下拖曳、可放大縮小的地圖。
 * - 地球雕塑在正中央，四周是萬國旗；分數高的花園最靠近中央，一圈一圈往外擴張（位置由後端每天結算一次）。
 * - 操作（手機優先）：單指拖曳＝移動、雙指＝縮放、右下角「＋」「－」鈕、「回我的花園」鈕、小地圖（點一下跳過去）；網頁滾輪也能縮放。
 * - 效能：只畫螢幕看得到的花園；縮很小時只畫色點，中等大小畫花園外觀，放大才畫名字與細節。
 * - 點一座花園＝下方浮出詳細卡片（名次升降、分數、優秀作品）；優秀作品直接點開看。
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { GARDEN_CELL, gardenLayout, type GardenMember } from "@homework/contract";
import { FLAG_RATIO, FLAG_SVG } from "./ada-flag-svgs";
import { globeSvg } from "./ada-art";
import { gardenSvg } from "./garden-art";

const INK = "#4a3a5a";
const TILE = 134; // 一座花園畫多大（世界像素）；格子 GARDEN_CELL 比它大一點，留縫
const MIN_Z = 0.12;
const MAX_Z = 2.4;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
// 地球四周的萬國旗（只畫 12 面當裝飾；每座花園自己的國旗另外掛在花園上）
const RING_FLAGS = ["TW", "US", "JP", "KR", "CN", "MY", "SG", "TH", "VN", "PH", "AU", "NZ"];
const PLAZA_R = 150;

type View3 = { tx: number; ty: number; z: number };

/** 單座花園（memo：地圖移動時不重畫）。 */
const Tile = memo(function Tile({ m, x, y, lod, selected, onPick }: { m: GardenMember; x: number; y: number; lod: 0 | 1 | 2; selected: boolean; onPick: (m: GardenMember) => void }) {
  const xml = useMemo(() => (lod ? gardenSvg(m) : ""), [m, lod]);
  const gold = m.picks.length > 0;
  if (lod === 0) {
    // 縮很小：色點（金邊＝有優秀作品、藍＝我）
    const d = 46;
    return (
      <Pressable onPress={() => onPick(m)} accessibilityRole="button" accessibilityLabel={`${m.name}，第 ${m.pos} 名`} style={{ position: "absolute", left: x - d / 2, top: y - d / 2, width: d, height: d, borderRadius: d / 2, backgroundColor: m.mine ? "#3d8bf2" : "#e8dcc4", borderWidth: gold ? 8 : 5, borderColor: gold ? "#ffc928" : INK }} />
    );
  }
  return (
    <Pressable onPress={() => onPick(m)} accessibilityRole="button" accessibilityLabel={`${m.name}的花園，第 ${m.pos} 名${gold ? "，有優秀作品" : ""}`} style={{ position: "absolute", left: x - TILE / 2, top: y - TILE / 2, width: TILE, height: TILE + 30 }}>
      <SvgXml xml={xml} width={TILE} height={TILE} />
      {/* 國旗（杜杜龍 2026-12-02 開放：依安麗會員編號開頭的國家）：花園左上角插一根旗桿 */}
      {m.country && FLAG_SVG[m.country] ? (
        <View pointerEvents="none" style={{ position: "absolute", left: 4, top: 2, width: 52, height: 52 }}>
          <View style={{ position: "absolute", left: 0, top: 0, width: 3, height: 50, borderRadius: 2, backgroundColor: "#d9dee6", borderWidth: 1, borderColor: INK }} />
          <View style={{ position: "absolute", left: 4, top: 1, width: 38, height: 38 / (FLAG_RATIO[m.country] ?? 1.5), borderWidth: 1.5, borderColor: INK }}>
            <SvgXml xml={FLAG_SVG[m.country]} width={35} height={35 / (FLAG_RATIO[m.country] ?? 1.5)} preserveAspectRatio="none" />
          </View>
        </View>
      ) : null}
      {/* 名次牌：左下角圓牌＋升降箭頭 */}
      <View style={{ position: "absolute", left: 2, top: TILE - 34, flexDirection: "row", alignItems: "center", gap: 2 }}>
        <View style={{ minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 5, backgroundColor: m.pos <= 3 ? "#ffc928" : "#fff2b8", borderWidth: 3, borderColor: INK, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "900", color: INK }}>{m.pos}</Text>
        </View>
        {m.prevPos != null && m.prevPos !== m.pos ? <Text style={{ fontSize: 16, fontWeight: "900", color: m.pos < m.prevPos ? "#2f9e44" : "#e03131" }}>{m.pos < m.prevPos ? "▲" : "▼"}</Text> : null}
      </View>
      {lod === 2 ? (
        <View style={{ position: "absolute", left: -10, right: -10, top: TILE - 6, alignItems: "center" }} pointerEvents="none">
          <View style={{ backgroundColor: m.mine ? "#3d8bf2" : "rgba(255,253,240,.94)", borderWidth: 2.5, borderColor: INK, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 1, maxWidth: TILE + 20 }}>
            <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "900", color: m.mine ? "#fff" : INK }}>{m.mine ? `我・${m.name}` : m.name}</Text>
          </View>
        </View>
      ) : null}
      {selected ? <View pointerEvents="none" style={{ position: "absolute", left: -6, top: -6, width: TILE + 12, height: TILE + 12, borderRadius: (TILE + 12) / 2, borderWidth: 4, borderColor: "#ff6f91" }} /> : null}
    </Pressable>
  );
});

export type GardenMapHandle = { zoomBy: (f: number) => void; goTo: (x: number, y: number, z?: number) => void };

export function GardenMap({ members, mineId, selected, onPick, size, controlRef, bottomInset = 0, onView }: { members: GardenMember[]; mineId: string | null; selected: string | null; onPick: (m: GardenMember | null) => void; size: { w: number; h: number }; controlRef?: { current: GardenMapHandle | null }; bottomInset?: number; /** 視角改變時通知（小地圖用）。 */ onView?: (v: View3) => void }) {
  const layout = useMemo(() => gardenLayout(members.length), [members.length]);
  const places = useMemo(() => members.map((m, i) => ({ m, ...layout[i] })), [members, layout]);
  const mine = places.find((p) => p.m.memberId === mineId) ?? null;
  const maxR = useMemo(() => Math.max(PLAZA_R + 40, ...layout.map((p) => Math.hypot(p.x, p.y) + GARDEN_CELL)), [layout]);

  // 視角：世界座標 (0,0)＝地球。tx、ty＝世界原點在螢幕上的位置；z＝放大倍率。
  const startView = useMemo<View3>(() => {
    const z = mine ? 0.9 : 0.8;
    return { tx: size.w / 2 - (mine?.x ?? 0) * z, ty: (size.h - bottomInset) / 2 - (mine?.y ?? 0) * z, z };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [view, setView] = useState<View3>(startView);
  const viewRef = useRef(view);
  useEffect(() => onView?.(startView), []); // eslint-disable-line react-hooks/exhaustive-deps
  const apply = useCallback((v: View3) => {
    const z = clamp(v.z, MIN_Z, MAX_Z);
    // 不讓地圖拖到完全看不到：世界中心離螢幕中心最多 maxR*z
    const lim = maxR * z;
    const nv = { z, tx: clamp(v.tx, size.w / 2 - lim, size.w / 2 + lim), ty: clamp(v.ty, size.h / 2 - lim, size.h / 2 + lim) };
    viewRef.current = nv;
    setView(nv);
    onView?.(nv);
  }, [maxR, size.h, size.w, onView]);
  const zoomAt = useCallback((f: number, sx: number, sy: number) => {
    const v = viewRef.current;
    const z = clamp(v.z * f, MIN_Z, MAX_Z);
    const k = z / v.z;
    apply({ z, tx: sx - (sx - v.tx) * k, ty: sy - (sy - v.ty) * k });
  }, [apply]);
  useEffect(() => {
    if (!controlRef) return;
    controlRef.current = {
      zoomBy: (f) => zoomAt(f, size.w / 2, (size.h - bottomInset) / 2),
      goTo: (x, y, z) => {
        const zz = z ?? Math.max(viewRef.current.z, 0.9);
        apply({ z: zz, tx: size.w / 2 - x * zz, ty: (size.h - bottomInset) / 2 - y * zz });
      },
    };
  });

  // 手勢：單指拖曳、雙指縮放（用觸控點的距離比例；放大中心在兩指中間）
  const g = useRef<{ v: View3; d: number; mx: number; my: number } | null>(null);
  const touches = (e: { nativeEvent: { touches: ReadonlyArray<{ pageX: number; pageY: number }> } }) => e.nativeEvent.touches;
  const pan = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponderCapture: (e, gs) => touches(e).length >= 2 || Math.abs(gs.dx) > 6 || Math.abs(gs.dy) > 6,
        onPanResponderGrant: (e) => {
          const t = touches(e);
          g.current = { v: viewRef.current, d: t.length >= 2 ? Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY) : 0, mx: t.length >= 2 ? (t[0].pageX + t[1].pageX) / 2 : 0, my: t.length >= 2 ? (t[0].pageY + t[1].pageY) / 2 : 0 };
        },
        onPanResponderMove: (e, gs) => {
          const t = touches(e);
          const s = g.current;
          if (!s) return;
          if (t.length >= 2) {
            const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
            if (!s.d) {
              g.current = { v: viewRef.current, d, mx: (t[0].pageX + t[1].pageX) / 2, my: (t[0].pageY + t[1].pageY) / 2 };
              return;
            }
            const z = clamp(s.v.z * (d / s.d), MIN_Z, MAX_Z);
            const k = z / s.v.z;
            const cx = (t[0].pageX + t[1].pageX) / 2;
            const cy = (t[0].pageY + t[1].pageY) / 2;
            apply({ z, tx: cx - (s.mx - s.v.tx) * k, ty: cy - (s.my - s.v.ty) * k });
          } else if (!s.d) apply({ ...s.v, tx: s.v.tx + gs.dx, ty: s.v.ty + gs.dy });
        },
        onPanResponderRelease: () => {
          g.current = null;
        },
        onPanResponderTerminate: () => {
          g.current = null;
        },
      }),
    [apply],
  );
  // 網頁：滑鼠滾輪縮放
  const box = useRef<React.ComponentRef<typeof View>>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      zoomAt(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // 只畫看得到的花園：用「取整後的視角」算，拖曳時不用每一格都重算
  const q = { tx: Math.round(view.tx / 80) * 80, ty: Math.round(view.ty / 80) * 80, z: Math.round(view.z * 20) / 20 };
  const lod: 0 | 1 | 2 = q.z < 0.3 ? 0 : q.z < 0.62 ? 1 : 2;
  const visible = useMemo(() => {
    const pad = 200;
    const x0 = (-q.tx - pad) / q.z;
    const x1 = (size.w - q.tx + pad) / q.z;
    const y0 = (-q.ty - pad) / q.z;
    const y1 = (size.h - q.ty + pad) / q.z;
    return places.filter((p) => p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1);
  }, [places, q.tx, q.ty, q.z, size.h, size.w]);

  // 背景：地球雕塑、石磚廣場、萬國旗圈、每一圈的淡淡環線（一張 SVG）
  const globe = useMemo(() => globeSvg(0, 0, 70, 120), []);
  const ringsXml = useMemo(() => {
    const rs = [...new Set(layout.map((p) => Math.round(Math.hypot(p.x, p.y))))];
    return rs.map((r) => `<circle r="${r}" fill="none" stroke="#2f7a3a" stroke-width="3" stroke-dasharray="3 14" stroke-linecap="round" opacity=".38"/>`).join("");
  }, [layout]);
  const bgXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-maxR} ${-maxR} ${2 * maxR} ${2 * maxR}"><defs><radialGradient id="gr" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8fd47a"/><stop offset="1" stop-color="#5fb04e"/></radialGradient></defs><circle r="${maxR}" fill="url(#gr)"/>${ringsXml}<circle r="${PLAZA_R}" fill="#e9dcc0" stroke="${INK}" stroke-width="5"/><circle r="${PLAZA_R - 10}" fill="none" stroke="#c9b894" stroke-width="3" stroke-dasharray="16 8"/></svg>`;

  return (
    <View
      ref={box}
      {...pan.panHandlers}
      {...(Platform.OS === "web" ? { dataSet: { noPullRefresh: "" } } : {})}
      style={[{ width: size.w, height: size.h, overflow: "hidden", backgroundColor: "#5fb04e" }, (Platform.OS === "web" ? { touchAction: "none" } : null) as object]}
    >
      <View style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, transform: [{ translateX: view.tx }, { translateY: view.ty }, { scale: view.z }], transformOrigin: "0px 0px" } as object}>
        <View pointerEvents="none" style={{ position: "absolute", left: -maxR, top: -maxR, width: 2 * maxR, height: 2 * maxR }}>
          <SvgXml xml={bgXml} width={2 * maxR} height={2 * maxR} />
        </View>
        {/* 萬國旗圈（裝飾） */}
        {RING_FLAGS.map((c, i) => {
          const a = (i / RING_FLAGS.length) * Math.PI * 2 - Math.PI / 2;
          const w = 46;
          return FLAG_SVG[c] ? (
            <View key={c} pointerEvents="none" style={{ position: "absolute", left: Math.cos(a) * 112 - w / 2, top: Math.sin(a) * 112 - 18, width: w, height: 31, borderWidth: 2, borderColor: INK }}>
              <SvgXml xml={FLAG_SVG[c]} width={w - 4} height={27} preserveAspectRatio="none" />
            </View>
          ) : null;
        })}
        <View pointerEvents="none" style={{ position: "absolute", left: -82, top: -82, width: 164, height: 164 }}>
          <SvgXml xml={globe} width={164} height={164} />
        </View>
        {visible.map((p) => (
          <Tile key={p.m.memberId} m={p.m} x={p.x} y={p.y} lod={lod} selected={selected === p.m.memberId} onPick={onPick} />
        ))}
      </View>
    </View>
  );
}

/** 小地圖：每座花園一個小點（我＝藍、有優秀作品＝金），白框＝目前看到的範圍；點一下跳到那裡。 */
export function MiniMap({ members, view, size, onGo }: { members: GardenMember[]; view: View3; size: { w: number; h: number }; onGo: (x: number, y: number) => void }) {
  const layout = useMemo(() => gardenLayout(members.length), [members.length]);
  const maxR = useMemo(() => Math.max(PLAZA_R + 40, ...layout.map((p) => Math.hypot(p.x, p.y) + GARDEN_CELL)), [layout]);
  const S = 96;
  const k = S / (2 * maxR);
  const xml = useMemo(() => {
    let g = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-maxR} ${-maxR} ${2 * maxR} ${2 * maxR}"><circle r="${maxR}" fill="#5fb04e"/><circle r="${PLAZA_R}" fill="#e9dcc0"/>`;
    members.forEach((m, i) => {
      const p = layout[i];
      g += `<circle cx="${p.x}" cy="${p.y}" r="${m.mine ? 46 : 32}" fill="${m.mine ? "#3d8bf2" : m.picks.length ? "#ffc928" : "#fff7dc"}" stroke="${INK}" stroke-width="10"/>`;
    });
    return g + "</svg>";
  }, [members, layout, maxR]);
  const vx = (-view.tx / view.z) * k + S / 2;
  const vy = (-view.ty / view.z) * k + S / 2;
  const vw = (size.w / view.z) * k;
  const vh = (size.h / view.z) * k;
  return (
    <Pressable
      accessibilityLabel="小地圖，點一下跳到那裡"
      accessibilityRole="button"
      onPress={(e) => {
        const { locationX, locationY } = e.nativeEvent;
        onGo(((locationX - S / 2) / k), ((locationY - S / 2) / k));
      }}
      style={{ width: S, height: S, borderRadius: 14, borderWidth: 3, borderColor: INK, overflow: "hidden", backgroundColor: "#5fb04e" }}
    >
      <SvgXml xml={xml} width={S} height={S} />
      <View pointerEvents="none" style={{ position: "absolute", left: clamp(vx, -S, S), top: clamp(vy, -S, S), width: Math.min(vw, S * 2), height: Math.min(vh, S * 2), borderWidth: 2, borderColor: "#fff", backgroundColor: "rgba(255,255,255,.12)" }} />
    </Pressable>
  );
}

export type { View3 };
export { MAX_Z, MIN_Z };
