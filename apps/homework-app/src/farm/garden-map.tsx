/**
 * 後花園地圖（杜杜龍 2026-12-02）：同一份作業所有同學的花園，一整張可左右上下拖曳、可放大縮小的地圖。
 * - 地球雕塑在正中央，四周是萬國旗；分數高的花園最靠近中央，一圈一圈往外擴張（位置由後端每天結算一次）。
 * - 操作（手機優先）：單指拖曳＝移動、雙指＝縮放、右下角「＋」「－」鈕、「回我的花園」鈕、小地圖（點一下跳過去）；網頁滾輪也能縮放。
 * - 效能：只畫螢幕看得到的花園；縮很小時只畫色點，中等大小畫花園外觀，放大才畫名字與細節。
 * - 點一座花園＝下方浮出詳細卡片（名次升降、分數、優秀作品）；優秀作品直接點開看。
 */
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import { ScopedSvgXml } from "./svg-ids";
import { GARDEN_CELL, gardenLayout, type GardenMember, type GardenTeacher } from "@homework/contract";
import { Avatar } from "@/kit";
import { globeSvg } from "./ada-art";
import { gardenSvg } from "./garden-art";

const INK = "#4a3a5a";
const TILE = 134; // 一座花園畫多大（世界像素）；格子 GARDEN_CELL 比它大一點，留縫
const MIN_Z = 0.12;
const MAX_Z = 2.4;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const PLAZA_R = 150;
/** 頭像大小（世界像素）：班主任與縮小時的同學頭像一樣大（杜杜龍 2026-12-02）。 */
const AV = 56;

type View3 = { tx: number; ty: number; z: number };

/** 中央的不鏽鋼地球：一直慢慢旋轉（每 0.12 秒轉一點）；沒有任何國旗（杜杜龍 2026-12-02）。 */
function SpinGlobe() {
  const [lon, setLon] = useState(120);
  useEffect(() => {
    const t = setInterval(() => setLon((v) => (v + 6) % 360), 250);
    return () => clearInterval(t);
  }, []);
  const xml = useMemo(() => globeSvg(0, 0, 100, lon), [lon]);
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: -112, top: -112, width: 224, height: 224 }}>
      <ScopedSvgXml xml={xml} width={224} height={224} />
    </View>
  );
}

/**
 * 班主任與助教（杜杜龍 2026-12-02）：不排名、沒有花園縮圖，在地球上方的空白處、和廣場圓形邊緣重疊的位置排成一列，
 * 只顯示頭像、名字和獎銜（獎銜是 Amway 資料，只有本人看得到自己的）；人多時一列放 5 位，往上多排幾列。
 */
/** 班主任專屬的小皇冠（金色三尖冠＋三顆寶石，畫在頭像上方）。 */
const CROWN_XML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32"><path d="M4 26 L2 8 L14 17 L24 3 L34 17 L46 8 L44 26 Z" fill="#ffd23a" stroke="#4a3a5a" stroke-width="3" stroke-linejoin="round"/><rect x="4" y="25" width="40" height="6" rx="2" fill="#ffb300" stroke="#4a3a5a" stroke-width="3"/><circle cx="24" cy="16" r="3" fill="#ff4d6d" stroke="#4a3a5a" stroke-width="1.6"/><circle cx="13" cy="21" r="2.2" fill="#4dabf7" stroke="#4a3a5a" stroke-width="1.4"/><circle cx="35" cy="21" r="2.2" fill="#69db7c" stroke="#4a3a5a" stroke-width="1.4"/></svg>`;

function Teachers({ teachers, selected, onPick }: { teachers: GardenTeacher[]; selected: string | null; onPick: (t: GardenTeacher) => void }) {
  if (!teachers.length) return null;
  const PER_ROW = 5;
  const W = 124;
  return (
    <>
      {teachers.map((t, i) => {
        const row = Math.floor(i / PER_ROW);
        const inRow = Math.min(PER_ROW, teachers.length - row * PER_ROW);
        const col = i % PER_ROW;
        const x = (col - (inRow - 1) / 2) * W;
        const y = -PLAZA_R + 6 - row * 140;
        return (
          <Pressable key={t.memberId} onPress={() => onPick(t)} accessibilityRole="button" accessibilityLabel={`${t.name}班主任，點一下看資訊`} style={{ position: "absolute", left: x - W / 2, top: y - 62, width: W, alignItems: "center" }}>
            <View style={{ marginBottom: -8, zIndex: 2 }}>
              <ScopedSvgXml xml={CROWN_XML} width={44} height={30} />
            </View>
            <View style={{ borderWidth: 4, borderColor: selected === t.memberId ? "#ff6f91" : "#ffb300", borderRadius: 34, overflow: "hidden", backgroundColor: "#fff" }}>
              <Avatar name={t.name} url={t.avatarUrl} sizePx={AV} />
            </View>
            <View style={{ marginTop: 2, backgroundColor: "#fff2b8", borderWidth: 2.5, borderColor: INK, borderRadius: 12, paddingHorizontal: 8, paddingVertical: 1, maxWidth: W }}>
              <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "900", color: INK }}>{`${t.name} 班主任`}</Text>
            </View>
            {t.rank ? (
              <View style={{ marginTop: 2, backgroundColor: "#ffb347", borderWidth: 2, borderColor: INK, borderRadius: 10, paddingHorizontal: 6 }}>
                <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "900", color: INK }}>{t.rank}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </>
  );
}

/** 組長／副組長標籤：放在名字右邊同一列（杜杜龍 2026-12-02）。 */
function RoleBadge({ m, size }: { m: GardenMember; size: number }) {
  if (!m.isLeader && !m.isVice) return null;
  return (
    <View style={{ flexShrink: 0, marginLeft: size * 0.3, backgroundColor: m.isLeader ? "#ffc928" : "#9ae6a0", borderWidth: Math.max(1.5, size / 7), borderColor: INK, borderRadius: size * 0.7, paddingHorizontal: size * 0.4 }}>
      <Text style={{ fontSize: size, fontWeight: "900", color: INK }}>{m.isLeader ? "組長" : "副組長"}</Text>
    </View>
  );
}

/** 單座花園（memo：地圖移動時不重畫）。 */
const Tile = memo(function Tile({ m, x, y, lod, selected, onPick }: { m: GardenMember; x: number; y: number; lod: 0 | 1 | 2; selected: boolean; onPick: (m: GardenMember) => void }) {
  const xml = useMemo(() => (lod ? gardenSvg(m) : ""), [m, lod]);
  const gold = m.picks.length > 0;
  if (lod === 0) {
    // 縮很小：改用他的頭像（尺寸與班主任的頭像一樣大；金邊＝有優秀作品、藍邊＝我，粉紅環＝選中），名字仍然顯示（杜杜龍 2026-12-02）
    const d = AV + 8;
    return (
      <Pressable onPress={() => onPick(m)} accessibilityRole="button" accessibilityLabel={`${m.name}，第 ${m.pos} 名`} style={{ position: "absolute", left: x - 90, top: y - d / 2, width: 180, alignItems: "center" }}>
        <View style={{ borderWidth: 4, borderColor: selected ? "#ff6f91" : m.mine ? "#3d8bf2" : gold ? "#ffc928" : INK, borderRadius: d / 2, overflow: "hidden", backgroundColor: "#fff" }}>
          <Avatar name={m.name} url={m.avatarUrl} sizePx={AV} />
        </View>
        {/* 名字跟著地圖一起縮小（杜杜龍 2026-12-02：縮小時名字也要在） */}
        <View style={{ marginTop: 4, flexDirection: "row", alignItems: "center", maxWidth: 180 }}>
          <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 30, fontWeight: "900", color: m.mine ? "#1d4f9c" : INK, textShadowColor: "#fffdf0", textShadowRadius: 4, textShadowOffset: { width: 0, height: 0 } }}>{m.name}</Text>
          <RoleBadge m={m} size={20} />
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={() => onPick(m)} accessibilityRole="button" accessibilityLabel={`${m.name}的花園，第 ${m.pos} 名${gold ? "，有優秀作品" : ""}`} style={{ position: "absolute", left: x - TILE / 2, top: y - TILE / 2, width: TILE, height: TILE + 30 }}>
      <ScopedSvgXml xml={xml} width={TILE} height={TILE} />
      {/* 名次牌：左下角圓牌＋升降箭頭 */}
      <View style={{ position: "absolute", left: 2, top: TILE - 34, flexDirection: "row", alignItems: "center", gap: 2 }}>
        <View style={{ minWidth: 30, height: 30, borderRadius: 15, paddingHorizontal: 5, backgroundColor: m.pos <= 3 ? "#ffc928" : "#fff2b8", borderWidth: 3, borderColor: INK, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ fontSize: 14, fontWeight: "900", color: INK }}>{m.pos}</Text>
        </View>
        {m.prevPos != null && m.prevPos !== m.pos ? <Text style={{ fontSize: 16, fontWeight: "900", color: m.pos < m.prevPos ? "#2f9e44" : "#e03131" }}>{m.pos < m.prevPos ? "▲" : "▼"}</Text> : null}
      </View>
      {lod >= 1 ? (
        <View style={{ position: "absolute", left: -20, right: -20, top: TILE - 6, alignItems: "center" }} pointerEvents="none">
          {/* 名字膠囊左邊放他的頭像（杜杜龍 2026-12-02） */}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: m.mine ? "#3d8bf2" : "rgba(255,253,240,.94)", borderWidth: 2.5, borderColor: INK, borderRadius: 14, paddingLeft: 2, paddingRight: 8, paddingVertical: 1, maxWidth: TILE + 40 }}>
            <View style={{ borderRadius: 11, overflow: "hidden", backgroundColor: "#fff" }}><Avatar name={m.name} url={m.avatarUrl} sizePx={22} /></View>
            <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, fontWeight: "900", color: m.mine ? "#fff" : INK }}>{m.mine ? `我・${m.name}` : m.name}</Text>
            <RoleBadge m={m} size={12} />
          </View>
        </View>
      ) : null}
      {selected ? <View pointerEvents="none" style={{ position: "absolute", left: -6, top: -6, width: TILE + 12, height: TILE + 12, borderRadius: (TILE + 12) / 2, borderWidth: 4, borderColor: "#ff6f91" }} /> : null}
    </Pressable>
  );
});

export type GardenMapHandle = { zoomBy: (f: number) => void; goTo: (x: number, y: number, z?: number) => void };

export function GardenMap({ members, teachers = [], mineId, selected, onPick, onPickTeacher, onBackground, size, controlRef, bottomInset = 0, onView }: { members: GardenMember[]; teachers?: GardenTeacher[]; mineId: string | null; selected: string | null; onPick: (m: GardenMember | null) => void; /** 點班主任頭像（選中的編號與同學共用 selected）。 */ onPickTeacher?: (t: GardenTeacher) => void; /** 點地圖空白處。 */ onBackground?: () => void; size: { w: number; h: number }; controlRef?: { current: GardenMapHandle | null }; bottomInset?: number; /** 視角改變時通知（小地圖用）。 */ onView?: (v: View3) => void }) {
  const layout = useMemo(() => gardenLayout(members.length), [members.length]);
  const places = useMemo(() => members.map((m, i) => ({ m, ...layout[i] })), [members, layout]);
  const mine = places.find((p) => p.m.memberId === mineId) ?? null;
  const maxR = useMemo(() => Math.max(PLAZA_R + 40 + Math.ceil(teachers.length / 5) * 140, ...layout.map((p) => Math.hypot(p.x, p.y) + GARDEN_CELL)), [layout, teachers.length]);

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
  const ringsXml = useMemo(() => {
    const rs = [...new Set(layout.map((p) => Math.round(Math.hypot(p.x, p.y))))];
    return rs.map((r) => `<circle r="${r}" fill="none" stroke="#2f7a3a" stroke-width="3" stroke-dasharray="3 14" stroke-linecap="round" opacity=".38"/>`).join("");
  }, [layout]);
  const bgXml = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-maxR} ${-maxR} ${2 * maxR} ${2 * maxR}"><defs><radialGradient id="gr" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#8fd47a"/><stop offset="1" stop-color="#5fb04e"/></radialGradient></defs><circle r="${maxR}" fill="url(#gr)"/>${ringsXml}<circle r="${PLAZA_R}" fill="#e9dcc0" stroke="${INK}" stroke-width="5"/><circle r="${PLAZA_R - 10}" fill="none" stroke="#c9b894" stroke-width="3" stroke-dasharray="16 8"/></svg>`;

  return (
    <View
      ref={box}
      {...pan.panHandlers}
      style={[{ width: size.w, height: size.h, overflow: "hidden", backgroundColor: "#5fb04e" }, (Platform.OS === "web" ? { touchAction: "none" } : null) as object]}
    >
      {/* 空白處：點任意處收起資訊卡（拖曳會取消這個點擊） */}
      <Pressable onPress={onBackground} accessibilityLabel="地圖空白處，點一下收起資訊卡" style={StyleSheet.absoluteFill} />
      <View style={{ position: "absolute", left: 0, top: 0, width: 1, height: 1, transform: [{ translateX: view.tx }, { translateY: view.ty }, { scale: view.z }], transformOrigin: "0px 0px" } as object}>
        <View pointerEvents="none" style={{ position: "absolute", left: -maxR, top: -maxR, width: 2 * maxR, height: 2 * maxR }}>
          <ScopedSvgXml xml={bgXml} width={2 * maxR} height={2 * maxR} />
        </View>
        <SpinGlobe />
        <Teachers teachers={teachers} selected={selected} onPick={(t) => onPickTeacher?.(t)} />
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
      <ScopedSvgXml xml={xml} width={S} height={S} />
      <View pointerEvents="none" style={{ position: "absolute", left: clamp(vx, -S, S), top: clamp(vy, -S, S), width: Math.min(vw, S * 2), height: Math.min(vh, S * 2), borderWidth: 2, borderColor: "#fff", backgroundColor: "rgba(255,255,255,.12)" }} />
    </Pressable>
  );
}

export type { View3 };
export { MAX_Z, MIN_Z };
