/**
 * 交誼廳的「國旗景深走廊」（杜杜龍 2026-12-02）：61 國國旗左右各一排旗桿、由近到遠往中間消失點排開；
 * 上下滑動（手機手指、網頁滑鼠滾輪、右下的 ▲▼ 鈕）＝在走廊裡前進／後退：最近的一對旗子變大、走到身後淡出，遠處的旗子一對一對走近。
 * 放開手後會慢慢滑行再停到整對旗子（停下來時最前面一對是「目前看的國家」，下方顯示國名）；點遠處的旗子會直接走到它面前，點最近的旗子顯示國名。
 * 只畫眼前的約 10 對（不是全部 61 面都畫），所以不卡、也不會因為一次畫太多而讓進交誼廳時整頁空白。
 * 位置用「透視縮放」算：第 d 排的縮放 k＝1／(1＋0.5d)，旗桿底部沿著兩條往中間收斂的線排列；旗面細條依遠近用不同精細度（近：8 條＋明暗、中：5 條、遠：4 條）。
 * 場景上方的四大基石展板不會被擋住：走廊區從展板底座下面開始。
 */
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PanResponder, Platform, Text, View } from "react-native";
import { flash } from "@/kit";
import { AMWAY_MARKETS, type Market } from "./ada-flag-data";
import { WavingFlag } from "./ada-flag-wave";
import { Squish } from "./fx";

const INK = "#4a3a5a";
const ROWS = Math.ceil(AMWAY_MARKETS.length / 2);
const FLAG_W = 76; // 最近那一面旗的寬度（像素）
const K = 0.5; // 透視強度：愈大，遠近縮放愈明顯
const FAR = 9; // 看得到前方幾排（超過就不畫）

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const scaleOf = (d: number) => (d >= 0 ? 1 / (1 + K * d) : 1 - d * 0.7);
const opacityOf = (d: number) => (d < 0 ? clamp(1 + d / 0.9, 0, 1) : clamp((FAR - d) / 2.2, 0, 1));
const tierOf = (d: number) => (d < 2.6 ? FLAG_W : d < 5.6 ? 46 : 30);

type Pole = { m: Market; r: number; side: 0 | 1; i: number };
const POLES: Pole[] = AMWAY_MARKETS.map((m, i) => ({ m, i, r: Math.floor(i / 2), side: (i % 2) as 0 | 1 }));

export function FlagDepth({ width, height }: { width: number; height: number }) {
  const [pos, setPos] = useState(0);
  const posRef = useRef(0);
  const raf = useRef<number | null>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const STEP = Math.max(90, height * 0.3); // 手指滑動多少像素＝前進一排
  const set = useCallback((v: number) => {
    posRef.current = v;
    setPos(v);
  }, []);
  const stop = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);
  /** 滑順地走到第 target 排（停在整對旗子上）。 */
  const glide = useCallback(
    (target: number, ms = 280) => {
      stop();
      const from = posRef.current;
      const to = clamp(Math.round(target), 0, ROWS - 1);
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
  /** 放開手後依速度（排／秒）慢慢滑行，速度小了就停到最近的一對。 */
  const fling = useCallback(
    (v0: number) => {
      stop();
      let v = clamp(v0, -9, 9);
      let last = Date.now();
      const tick = () => {
        const now = Date.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        let p = posRef.current + v * dt;
        v *= Math.exp(-dt * 3.4);
        if (p < 0 || p > ROWS - 1) {
          p = clamp(p, 0, ROWS - 1);
          v = 0;
        }
        set(p);
        if (Math.abs(v) < 0.35) {
          raf.current = null;
          glide(p, 240);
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
        onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderGrant: () => {
          stop();
          start.current = posRef.current;
        },
        onPanResponderMove: (_, g) => set(clamp(start.current - g.dy / STEP, -0.3, ROWS - 0.7)),
        onPanResponderRelease: (_, g) => fling((-g.vy * 1000) / STEP),
        onPanResponderTerminate: () => glide(posRef.current),
      }),
    [STEP, fling, glide, set, stop],
  );

  // 網頁：滑鼠滾輪＝前進後退（停手 0.15 秒後停到整對）
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      set(clamp(posRef.current + e.deltaY / (STEP * 1.4), -0.3, ROWS - 0.7));
      clearTimeout(timer);
      timer = setTimeout(() => glide(posRef.current), 150);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [STEP, glide, set, stop]);

  const front = clamp(Math.round(pos), 0, ROWS - 1);
  const names = [POLES[front * 2]?.m.name, POLES[front * 2 + 1]?.m.name].filter(Boolean).join("・");
  const poleH0 = Math.min(150, height * 0.42);
  const cx = width / 2;
  const yh = poleH0 * 0.2 + 2; // 地平線（消失點）
  const yb = height * 0.8; // 最近一排旗桿底部
  const lo = Math.floor(pos) - 1;
  const hi = Math.ceil(pos) + FAR;
  const shown = POLES.filter((p) => p.r >= lo && p.r <= hi && p.r - pos > -0.95 && p.r - pos < FAR).sort((a, b) => b.r - a.r || a.side - b.side);

  return (
    <View
      ref={box}
      {...pan.panHandlers}
      {...(Platform.OS === "web" ? { dataSet: { noPullRefresh: "" } } : {})}
      style={[{ width, height, overflow: "hidden" }, (Platform.OS === "web" ? { touchAction: "none" } : null) as object]}
    >
      {shown.map(({ m, r, side, i }) => {
        const d = r - pos;
        const k = scaleOf(d);
        const baseY = yh + (yb - yh) * k;
        const px = side === 0 ? cx - (cx - 10) * k : cx + (cx - 14 - FLAG_W - 4) * k;
        const tier = tierOf(d);
        return (
          <View
            key={m.code}
            pointerEvents="box-none"
            style={{ position: "absolute", left: px, top: baseY - poleH0, width: FLAG_W + 10, height: poleH0, opacity: opacityOf(d), transform: [{ scale: k }], transformOrigin: "0% 100%" } as object}
          >
            <View pointerEvents="none" style={{ position: "absolute", left: 0, bottom: 0, width: 5, height: poleH0, borderRadius: 3, backgroundColor: "#d9dee6", borderWidth: 1.6, borderColor: INK }} />
            <View pointerEvents="none" style={{ position: "absolute", left: -3, top: -6, width: 11, height: 11, borderRadius: 6, backgroundColor: "#ffc928", borderWidth: 1.6, borderColor: INK }} />
            <Squish
              onPress={() => (d > 0.6 ? glide(r) : flash(m.name, "安麗市場"))}
              accessibilityRole="button"
              accessibilityLabel={`${m.name}國旗`}
              style={{ position: "absolute", left: 4, top: 3, width: FLAG_W, height: Math.round((FLAG_W * 2) / 3), transformOrigin: "0% 0%" } as object}
            >
              <View style={{ width: tier, transform: [{ scale: FLAG_W / tier }], transformOrigin: "0% 0%" } as object}>
                <WavingFlag market={m} width={tier} phase={i * 2 + side} />
              </View>
            </Squish>
          </View>
        );
      })}
      {/* 下方：目前這一對的國名＋前進／後退鈕 */}
      <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
        <Step label="後退" glyph="▼" onPress={() => glide(posRef.current - 1)} disabled={front <= 0} />
        <View pointerEvents="none" style={{ minWidth: 150, maxWidth: width - 130, alignItems: "center", backgroundColor: "#fff2b8", borderWidth: 3, borderColor: INK, borderTopLeftRadius: 18, borderTopRightRadius: 8, borderBottomRightRadius: 16, borderBottomLeftRadius: 8, paddingHorizontal: 10, paddingVertical: 2 }}>
          <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "900", color: INK }}>{names}</Text>
          <Text style={{ fontSize: 10, fontWeight: "800", color: INK, opacity: 0.7 }}>{`上下滑動看各國國旗　${Math.min(AMWAY_MARKETS.length, front * 2 + 1)}～${Math.min(AMWAY_MARKETS.length, front * 2 + 2)}／${AMWAY_MARKETS.length}`}</Text>
        </View>
        <Step label="前進" glyph="▲" onPress={() => glide(posRef.current + 1)} disabled={front >= ROWS - 1} />
      </View>
    </View>
  );
}

function Step({ glyph, label, onPress, disabled }: { glyph: string; label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Squish onPress={disabled ? () => undefined : onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}>
      <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center", backgroundColor: disabled ? "#e6dfc7" : "#fff2b8", borderWidth: 3, borderColor: INK, borderRadius: 14, opacity: disabled ? 0.55 : 1 }}>
        <Text style={{ fontSize: 20, fontWeight: "900", color: INK }}>{glyph}</Text>
      </View>
    </Squish>
  );
}
