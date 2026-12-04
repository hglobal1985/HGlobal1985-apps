/**
 * 橫式交誼廳的「國旗彩旗串」（杜杜龍 2026-12-03）：電腦、iPad 橫式、手機橫式用；直式仍是 ada-flags.tsx 的景深走廊。
 * - 一條旗繩從左掛到右（分三段微微下垂），61 國的國旗同樣大小掛在繩上，同一時間看到眼前十來面，其餘在左右兩邊（首尾相接成一圈）。
 * - 正中央那面＝被選中的國家：放大（2.4 倍，沒有外框）＋右上角綠色勾勾＋兩顆閃星星；其他旗子稍微變淡（只靠顏色不夠，所以有勾勾）。
 * - 換國家：直接點旗子（走到正中央）、手指左右滑動（放手會滑行再停到一面旗）、網頁滑鼠滾輪（橫向或直向都可以）。
 * - 國名與「安麗官網」連結不在這裡：另由 CountryLabel 放在右上角（同一行、壓印文字，跟直式同款）。
 * 旗面一律用同一個像素大小畫（WavingFlag 依大小各存一份點陣圖），放大用縮放，滑動時不會一直重畫；只有被選中的那面會飄。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Pressable, Text, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { SvgXml } from "react-native-svg";
import { playTick } from "@/lib/sound";
import type { Market } from "./ada-flag-data";
import { WavingFlag } from "./ada-flag-wave";
import { engraved, LINK_ICON, openSite, useFlagList } from "./ada-flags";
import { Squish, Twinkle } from "./fx";

const INK = "#4a3a5a";
const BIG = 2.4; // 被選中的旗子是其他旗子的幾倍大（杜杜龍 2026-12-03：要更大）
const TALL = 1.43; // 預留高度是照這個寬高比算的；比它更方的旗要縮窄
const SEGS = 3; // 旗繩分成幾段下垂
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mod = (n: number, m: number) => ((n % m) + m) % m;

/** 被選中那面旗（在旗繩最低處）的下緣離彩旗串頂端有多遠：舞台要讓出這麼多空間。 */
/** 被選中那面旗的寬度。 */
export const selectedWidth = (sz: number) => Math.round(sz * BIG);
export const buntingBottom = (sz: number) => Math.round(5 + sz * 0.8 + sz * BIG * 0.7);
/** 彩旗串需要的總高度（旗繩下垂＋最大那面旗＋留白），讓外面決定放在哪裡、舞台留多少空間。 */
export const buntingHeight = (sz: number) => Math.round(sz * 0.8 + sz * BIG * 0.7 + 16);

/** rightClear＝右上角國名文字佔的寬度、leftClear＝左上角資訊卡與信箱佔的寬度：旗子走進那兩帶就淡出（杜杜龍 2026-12-04：旗子不要從資訊卡後面冒出來）。 */
export function FlagBunting({ width, top, sz, country, onSelect, rightClear = 0, leftClear = 0, centerX, ui = 1 }: { width: number; top: number; sz: number; country?: string | null; onSelect?: (m: Market) => void; rightClear?: number; leftClear?: number; centerX?: number; ui?: number }) {
  const list = useFlagList(country);
  const N = list.length;
  const pitch = sz * 1.45; // 相鄰兩面旗的間距
  const sag = sz * 0.8; // 旗繩每段最低點下垂多少
  const x0 = leftClear ? leftClear : width * 0.02; // 有左上資訊卡時，旗繩從資訊卡右邊才開始：三個波浪都在看得到的地方、繩子也不會壓過資訊卡
  const x1 = width * 0.98;
  const segW = (x1 - x0) / SEGS;
  const ropeY = (x: number) => {
    const t = clamp((x - x0) / segW, 0, SEGS);
    const lt = t - Math.min(SEGS - 1, Math.floor(t));
    return 4 + sag * 4 * lt * (1 - lt);
  };
  const [pos, setPos] = useState(0);
  const posRef = useRef(0);
  const raf = useRef<number | null>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const touched = useRef(false);
  const set = useCallback((v: number) => {
    if (Math.round(v) !== Math.round(posRef.current)) playTick(); // 轉過一面旗就「搭」一聲（跟直式一樣）
    posRef.current = v;
    setPos(v);
  }, []);
  // 本人國家的資料晚一點才回來時，回到第一面旗（只在還沒被手指動過時）
  useEffect(() => {
    if (!touched.current) set(0);
  }, [list, set]);
  const stop = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);
  /** 滑順地走到第 target 面（停在整面旗上；不設邊界，首尾相接）。 */
  const glide = useCallback(
    (target: number, ms = 380) => {
      stop();
      const from = posRef.current;
      const to = Math.round(target);
      if (Math.abs(to - from) < 0.002) return set(to);
      const t0 = Date.now();
      const tick = () => {
        const t = Math.min(1, (Date.now() - t0) / ms);
        set(from + (to - from) * (1 - Math.pow(1 - t, 3)));
        raf.current = t < 1 ? requestAnimationFrame(tick) : null;
      };
      raf.current = requestAnimationFrame(tick);
    },
    [set, stop],
  );
  /** 放開手後依速度（面／秒）滑行，慢下來再停到最近的一面。 */
  const fling = useCallback(
    (v0: number) => {
      stop();
      let v = clamp(v0 * 0.6, -16, 16);
      let last = Date.now();
      const tick = () => {
        const now = Date.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const p = posRef.current + v * dt;
        v *= Math.exp(-dt * 3);
        set(p);
        if (Math.abs(v) < 0.5) {
          raf.current = null;
          glide(p, 360);
        } else raf.current = requestAnimationFrame(tick);
      };
      raf.current = requestAnimationFrame(tick);
    },
    [glide, set, stop],
  );
  useEffect(() => stop, [stop]);

  const start = useRef(0);
  const pan = useMemo(
    () =>
      PanResponder.create({
        // 只在「橫向」移動時搶手勢，點旗子（沒怎麼動）照常當點擊
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 6 && Math.abs(g.dx) > Math.abs(g.dy),
        onPanResponderGrant: () => {
          stop();
          touched.current = true;
          start.current = posRef.current;
        },
        onPanResponderMove: (_, g) => set(start.current - g.dx / ui / pitch),
        onPanResponderRelease: (_, g) => fling((-g.vx * 1000) / ui / pitch),
        onPanResponderTerminate: () => glide(posRef.current),
      }),
    [pitch, ui, fling, glide, set, stop],
  );
  // 網頁：滑鼠滾輪（橫向或直向）＝左右移動，停手 0.3 秒後停到整面旗
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      touched.current = true;
      const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      set(posRef.current + d / ui / (pitch * 3));
      clearTimeout(timer);
      timer = setTimeout(() => glide(posRef.current, 380), 300);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [pitch, glide, set, stop]);

  const base = Math.round(pos);
  const front = mod(base, N);
  const cur = list[front];
  useEffect(() => {
    if (cur) onSelect?.(cur);
  }, [cur, onSelect]);

  const cx = centerX ?? width / 2; // 被選中的旗子放的位置（橫式：國名正上方）
  const half = Math.ceil(width / pitch) + 2;
  const FW = Math.round(sz * BIG); // 所有旗面都用這個像素大小畫，要小一點就縮放
  const items = [];
  for (let k = -half; k <= half; k += 1) {
    const abs = base + k;
    const m = list[mod(abs, N)]!;
    const off = abs - pos;
    const t = Math.max(0, 1 - Math.abs(off)); // 1＝正中央被選中的，往兩邊遞減
    const x = cx + off * pitch + Math.sign(off) * sz * 0.8 * Math.min(1, Math.abs(off)); // 被選中的放大了，兩邊稍微讓開
    if (x < -FW || x > width + FW) continue;
    // 旗子右緣走進右上角國名的範圍就淡出
    const half2 = (sz * (1 + (BIG - 1) * t)) / 2;
    const fr = rightClear ? clamp(1 - (x + half2 - (width - rightClear)) / (sz * 0.8), 0, 1) : 1;
    const fl = leftClear ? clamp(1 - (leftClear - (x - half2)) / (sz * 0.8), 0, 1) : 1;
    const fade = t > 0.5 ? 1 : Math.min(fr, fl); // 被選中的那面永遠看得到
    if (fade <= 0) continue;
    items.push({ abs, m, off, t, x, fade });
  }
  items.sort((a, b) => a.t - b.t); // 被選中的最後畫＝在最上面
  const H = buntingHeight(sz);
  const rope = Array.from({ length: SEGS }, (_, i) => {
    const a = x0 + segW * i;
    return `M${a} 4Q${a + segW / 2} ${4 + sag * 2} ${a + segW} 4`;
  }).join("");

  return (
    <View
      ref={box}
      {...pan.panHandlers}
      accessibilityLabel="國旗：點旗子或左右滑動換國家"
      style={[{ position: "absolute", left: 0, top, width, height: H, overflow: "hidden" }, (Platform.OS === "web" ? { touchAction: "pan-y" } : null) as object]}
    >
      <Svg width={width} height={H} style={{ position: "absolute", left: 0, top: 0 }} pointerEvents="none">
        <Path d={rope} stroke={INK} strokeWidth={2.4} fill="none" strokeLinecap="round" />
      </Svg>
      {items.map(({ abs, m, off, t, x, fade }) => {
        const scale = (1 + (BIG - 1) * t) / BIG;
        const fw = Math.round(FW * Math.min(1, m.ratio / TALL)); // 接近正方形的旗（瑞士等）縮窄，高度不超過預留空間
        const fh = Math.round(fw / m.ratio);
        const y = ropeY(x) + 1;
        const sel = t > 0.6;
        return (
          <View key={abs} pointerEvents="box-none" style={{ position: "absolute", left: x - fw / 2, top: y, width: fw, height: fh, opacity: (0.62 + 0.38 * t) * fade, transform: [{ scale }], transformOrigin: "50% 0%" } as object}>
            <Squish
              onPress={() => (Math.abs(off) > 0.4 ? glide(abs) : undefined)} // 點已選中的旗子不跳任何提示（杜杜龍 2026-12-03）
              accessibilityRole="button"
              accessibilityLabel={`${m.name}國旗${sel ? "（目前選擇）" : ""}`}
              style={{ width: fw, height: fh }}
            >
              <View style={{ width: fw, height: fh }}>
                <WavingFlag soft density={ui} market={m} width={fw} phase={abs} anchor="left" animated={sel} />
              </View>
            </Squish>
          </View>
        );
      })}
      {/* 被選中那面的綠色勾勾與星星：不跟著旗子縮放，大小固定 */}
      {(() => {
        const f = items[items.length - 1];
        if (!f || f.t < 0.6) return null;
        const w = sz * BIG * Math.min(1, f.m.ratio / TALL);
        const h = w / f.m.ratio;
        const y = ropeY(f.x) + 1;
        const b = Math.max(16, Math.round(sz * 0.5));
        return (
          <View pointerEvents="none" style={{ position: "absolute", left: 0, top: 0, width, height: H, opacity: f.t }}>
            <View style={{ position: "absolute", left: f.x + w / 2 - b * 0.5, top: y - b * 0.4, width: b, height: b, borderRadius: b / 2, backgroundColor: "#2fb344", borderWidth: 2.5, borderColor: "#fff", alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: "#fff", fontWeight: "900", fontSize: b * 0.66, lineHeight: b * 0.86 }}>✓</Text>
            </View>
            <Twinkle size={sz * 0.45} color="#fff3a0" delay={0} style={{ left: f.x - w / 2 - sz * 0.5, top: y + h * 0.2 }} />
            <Twinkle size={sz * 0.36} color="#fff3a0" delay={500} style={{ left: f.x + w / 2 - sz * 0.1, top: y + h * 0.75 }} />
          </View>
        );
      })()}
    </View>
  );
}

/**
 * 右上角的國名＋「安麗官網」連結（杜杜龍 2026-12-03）：強制同一行、跟直式同款的壓印文字（沒有膠囊、沒有按鈕外框）；
 * 點一下開啟該國的安麗官方網站。國名太長時縮小字、最多一行（連結文字不縮）。
 */
export function CountryLabel({ m, maxWidth }: { m: Market | null; maxWidth: number }) {
  if (!m) return null;
  const fs = clamp(Math.floor((maxWidth - 20) / (m.name.length + 0.4)), 22, 30);
  return (
    <Pressable accessibilityRole="link" accessibilityLabel={`${m.name}安麗官方網站`} onPress={() => openSite(m)} hitSlop={8} style={{ alignItems: "center", gap: 0, maxWidth }}>
      <Text numberOfLines={1} style={[engraved, { fontSize: fs, letterSpacing: 2, color: "#5e3f12", flexShrink: 1, lineHeight: Math.round(fs * 1.15) }]}>{m.name}</Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
        <Text style={{ fontSize: 15, fontWeight: "900", color: "#6a4a1a" }}>安麗官網</Text>
        <SvgXml xml={LINK_ICON} width={19} height={19} />
      </View>
    </Pressable>
  );
}
