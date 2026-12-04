/**
 * 交誼廳的「國旗景深走廊」（杜杜龍 2026-12-02）：61 國國旗左右對稱各一排旗桿、由近到遠往中間消失點排開；
 * 上下滑動（手機手指、網頁滑鼠滾輪）＝在走廊裡前進／後退：最近的一對旗子走到身後時變得巨大、極度模糊、半透明，還會蓋過下方的功能按鈕（不擋點擊）後淡出；遠處的旗子一對一對走近，
 * 最遠端的旗子一路排到「四大基石展板」底座，跟展板黏在一起。放開手後會長長地滑行再停到整對旗子；滑動時四大基石展板跟著微微放大縮小（zoom），營造整體景深。
 * 下方顯示目前這對的國名，**點國名開啟該國的安麗官方網站**（網址來自 ada-flag-data.ts）；不顯示編號與總數，也沒有上下箭頭鈕。點遠處的旗子會走到它面前，點最近的旗子沒有反應（不跳提示）。
 * 只畫眼前的十來對（不是全部 61 面），所以不卡、也不會因為一次畫太多而讓進交誼廳時整頁空白。
 * 位置用「透視縮放」算：第 d 排的縮放 k＝1／(1＋0.5d)，旗桿底部沿著兩條往中間收斂的線排列；旗面依遠近用不同寬度（近 104、中 62、遠 40）。
 */
import type React from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, Linking, PanResponder, Platform, Pressable, Text, View } from "react-native";
import { SvgXml } from "react-native-svg";
import { AMWAY_MARKETS, type Market } from "./ada-flag-data";
import { WavingFlag } from "./ada-flag-wave";
import { Squish } from "./fx";
import { playTick } from "@/lib/sound";

const INK = "#4a3a5a";
const ROWS = AMWAY_MARKETS.length; // 一排＝一個國家，左右兩邊是同一面旗
const FLAG_W = 104; // 最近那一面旗的寬度（像素；杜杜龍 2026-12-02 要放大）
const K = 0.5; // 透視強度：愈大，遠近縮放愈明顯
const FAR = Platform.OS === "web" ? 11 : 8; // 看得到前方幾排（超過就不畫）
const PASS = 1.4; // 走過身邊後還看得到幾排（巨大模糊的那一段）

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** 透視縮放：d＝這排離你的排數（0＝最近一排，負數＝已經走過身邊，會變得更大）。 */
const scaleOf = (d: number) => (d >= 0 ? 1 / (1 + K * d) : 1 - d * 0.9);
const opacityOf = (d: number) => (d < 0 ? clamp((1 + d / PASS) / 0.35, 0, 1) * 0.8 : clamp(FAR - d, 0, 1));
const blurOf = (d: number) => (d < 0 ? clamp(-d * 2.2, 0, 3) : 0);
/** 遠方景深（杜杜龍 2026-12-02）：越遠越模糊（螢幕上的模糊半徑，像素）；近的兩排清楚，之後逐排變糊，最遠約 2 像素。 */
const farBlurOf = (d: number) => (d > 2.4 ? clamp((d - 2.4) * 0.1, 0, 0.8) : 0); // 輕微：遠方要清楚一些（杜杜龍 2026-12-02：之前太糊）
const tierOf = (d: number) => (d < 2.6 ? FLAG_W : d < 5.6 ? 62 : 40);

type Pole = { m: Market; r: number; side: 0 | 1 };
/** 每個國家一排：左右兩邊各插一面一樣的旗。 */
const polesOf = (list: Market[]): Pole[] => list.flatMap((m, r) => [{ m, r, side: 0 as const }, { m, r, side: 1 as const }]);

/** 刻字效果：淺色下緣＋深色上緣（網頁用雙層陰影；手機只有單層，留淺色下緣）。 */
export const engraved = {
  fontWeight: "900",
  textShadowColor: "rgba(255,235,180,.6)",
  textShadowOffset: { width: 0, height: 2 },
  textShadowRadius: 0,
  ...(Platform.OS === "web" ? { textShadow: "0 2px 0 rgba(255,235,180,.55), 0 -2px 1px rgba(0,0,0,.55)" } : null),
} as const as object;
/** 「開啟連結」小圖示（方框＋右上箭頭）。 */
export const LINK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#6a4a1a" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4L10 14"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>`;
export const openSite = (m: Market) => {
  if (Platform.OS === "web") window.open(m.url, "_blank", "noopener");
  else void Linking.openURL(m.url);
};

/** 國旗順序：每次進入交誼廳隨機（洗牌一次、停留期間不變），只有會員本人的國家永遠排第一支（杜杜龍 2026-12-02）；找不到本人國家就台灣。直式走廊與橫式彩旗串共用。 */
export function useFlagList(country?: string | null): Market[] {
  const shuffled = useRef<Market[] | null>(null);
  if (!shuffled.current) {
    const a = [...AMWAY_MARKETS];
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    shuffled.current = a;
  }
  return useMemo(() => {
    const code = (country || "TW").toUpperCase();
    const all = shuffled.current!;
    const own = all.find((m) => m.code === code) ?? all.find((m) => m.code === "TW")!;
    return [own, ...all.filter((m) => m !== own)];
  }, [country]);
}

export function FlagDepth({ width, height, zoom, bottomGap = 0, country, ui = 1, labelW, poleMax }: { poleMax?: number; labelW?: number; width: number; height: number; zoom?: Animated.Value; bottomGap?: number; country?: string | null; /** 整個畫面被放大幾倍（統一縮放）：手勢距離要除以它、國旗點陣要加密。 */ ui?: number }) {
  const list = useFlagList(country);
  const POLES = useMemo(() => polesOf(list), [list]);
  const first = 0;
  const [pos, setPos] = useState(first);
  const posRef = useRef(first);
  const raf = useRef<number | null>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const STEP = Math.max(90, height * 0.3); // 放手後的滑行速度換算（維持原本的慣性）
  const DRAG = STEP * 3.4; // 手指按住拖動時，多少像素＝前進一排（比慣性換算慢一點）
  const set = useCallback(
    (v: number) => {
      if (Math.round(v) !== Math.round(posRef.current)) playTick(); // 轉過一面旗就「搭」一聲（杜杜龍 2026-12-02）
      posRef.current = v;
      setPos(v);
      // 四大基石展板：前進時整體平順地放大（最多 4%，才不會把左右的展板推出畫面）。不加來回晃動的成分：快速滑行時晃動會變成抖動
      zoom?.setValue(1 + 0.04 * clamp(v / (ROWS - 1), 0, 1));
    },
    [zoom],
  );
  // 會員編號的國家資料晚一點才回來時，回到第一面旗（只在還沒被手指動過時）
  const touched = useRef(false);
  useEffect(() => {
    if (!touched.current) set(0);
  }, [list, set]);
  const stop = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
  }, []);
  /** 滑順地走到第 target 排（停在整對旗子上）。 */
  const glide = useCallback(
    (target: number, ms = 420) => {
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
  /** 放開手後依速度（排／秒）長長地滑行（摩擦力小），速度小了才停到最近的一對。 */
  const fling = useCallback(
    (v0: number) => {
      stop();
      // 放手後的滑行不要太衝（杜杜龍 2026-12-02：滑動太靈敏）；但快速用力滑時要加速（杜杜龍 2026-12-02）：超過 3 排／秒的部分放大，最快約 24 排／秒
      const fast = Math.max(0, Math.abs(v0) - 3);
      let v = clamp((Math.sign(v0) * (Math.min(Math.abs(v0), 3) + fast * 2.2)) * 0.7, -24, 24);
      let last = Date.now();
      const tick = () => {
        const now = Date.now();
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        let p = posRef.current + v * dt;
        v *= Math.exp(-dt * (Math.abs(v) > 7 ? 1.7 : 2.6)); // 快的時候摩擦力小，滑得更遠
        if (p < 0 || p > ROWS - 1) {
          p = clamp(p, 0, ROWS - 1);
          v = 0;
        }
        set(p);
        if (Math.abs(v) < 0.3) {
          raf.current = null;
          glide(p, 520);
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
          touched.current = true;
          start.current = posRef.current;
        },
        onPanResponderMove: (_, g) => set(clamp(start.current - g.dy / ui / DRAG, -0.3, ROWS - 0.7)),
        onPanResponderRelease: (_, g) => fling((-g.vy * 1000) / ui / STEP),
        onPanResponderTerminate: () => glide(posRef.current),
      }),
    [STEP, DRAG, ui, fling, glide, set, stop],
  );

  // 網頁：滑鼠滾輪＝前進後退（停手 0.3 秒後停到整對）
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const el = box.current as unknown as HTMLElement | null;
    if (!el?.addEventListener) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stop();
      const dy = Math.abs(e.deltaY);
      set(clamp(posRef.current + (Math.sign(e.deltaY) * (dy + Math.max(0, dy - 120) * 1.5)) / ui / (STEP * 3.2), -0.3, ROWS - 0.7)); // 用力滾（單次 120 以上）加速
      clearTimeout(timer);
      timer = setTimeout(() => glide(posRef.current, 520), 300);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      clearTimeout(timer);
    };
  }, [STEP, ui, glide, set, stop]);

  const front = clamp(Math.round(pos), 0, ROWS - 1);
  const cur = list[front];
  const poleH0 = Math.min(poleMax ?? 100, Math.max(height * 0.42, height * 0.8)); // 旗杆長度：平板走廊矮，上限由外面給（杜杜龍 2026-12-04：太短與太長都不行，取中間）
  const cx = width / 2;
  const kFar = 1 / (1 + K * FAR);
  const yh = poleH0 * kFar; // 最遠的旗桿底部：旗子頂端正好貼到上方四大基石展板的下緣
  const yb = height * 0.9; // 最近一排旗桿底部
  const lw = labelW ?? width; // 國名標籤的寬度：走廊收窄（平板）時由外面給較寬的值，國名才放得下
  const shown = POLES.filter((p) => p.r - pos > -PASS && p.r - pos < FAR).sort((a, b) => b.r - a.r || a.side - b.side);
  const wrapW = FLAG_W + 10;

  return (
    // 手勢（滑動）接在最外層：從旗子上開始滑也算；巨大模糊的旗子雖然畫到按鈕上面，但它們不接收觸控，不擋點擊
    <View
      ref={box}
      {...pan.panHandlers}
      style={[{ width, height }, (Platform.OS === "web" ? { touchAction: "none" } : null) as object]}
    >
      {shown.map(({ m, r, side }) => {
        const d = r - pos;
        const k = scaleOf(d);
        const kx = d < 0 ? 1 + (k - 1) * 0.5 : k; // 走過身邊的旗，橫向只往外推一半，才不會一下子全跑出畫面
        // 走過身邊的旗子：旗桿底部一路往下，消失點明顯超出螢幕下緣（bottomGap＝這塊區域下緣到螢幕底的距離）
        const baseY = d >= 0 ? yh + (yb - yh) * clamp((k - kFar) / (1 - kFar), 0, 1) : yb + (height + bottomGap + poleH0 * (1 + PASS * 0.9) - yb) * clamp(-d / PASS, 0, 1); // 一路滑到整面旗都在螢幕底下
        const tier = tierOf(d);
        // 旗杆長度＝旗面高度＋固定的杆身（杜杜龍 2026-12-04：瑞士旗是正方形，杆子被旗面蓋住看起來很短）
        const ph = Math.max(poleH0, Math.round(FLAG_W / m.ratio) + 3 + Math.round(poleH0 * 0.28));
        const left = side === 0;
        const poleX = left ? cx - (cx - 14) * kx : cx + (cx - 14) * kx;
        // 走過身邊的旗子用螢幕像素；遠方的旗子整組縮小了（k 很小），模糊半徑要先除以縮放，縮小後才是想要的螢幕像素
        const b = d < 0 ? blurOf(d) : farBlurOf(d) / Math.max(k, 0.1);
        const bq = Math.round(b * 2) / 2; // 每 0.5 像素換一檔，滑動時不用每一格重算濾鏡
        const blur = bq >= 0.5 ? (Platform.OS === "web" ? { filter: `blur(${bq.toFixed(1)}px)` } : { filter: [{ blur: bq }] }) : null;
        return (
          <View
            key={`${m.code}${side}`}
            pointerEvents={d < 0.3 ? "none" : "box-none"}
            style={[
              { position: "absolute", left: left ? poleX - 2.5 : poleX + 2.5 - wrapW, top: baseY - ph, width: wrapW, height: ph, opacity: opacityOf(d), transform: [{ scale: k }], transformOrigin: left ? "0% 100%" : "100% 100%" } as object,
              blur as object,
            ]}
          >
            <View pointerEvents="none" style={{ position: "absolute", [left ? "left" : "right"]: 0, bottom: 0, width: 5, height: ph, borderRadius: 3, backgroundColor: "#d9dee6", borderWidth: 1.6, borderColor: INK }} />
            <View pointerEvents="none" style={{ position: "absolute", [left ? "left" : "right"]: -3, top: -6, width: 11, height: 11, borderRadius: 6, backgroundColor: "#ffc928", borderWidth: 1.6, borderColor: INK }} />
            <Squish
              onPress={() => (d > 0.6 ? glide(r) : undefined)} // 點最前面的旗不跳任何提示（杜杜龍 2026-12-03）
              accessibilityRole="button"
              accessibilityLabel={`${m.name}國旗`}
              style={{ position: "absolute", [left ? "left" : "right"]: 4, top: 3, width: FLAG_W, height: Math.round(FLAG_W / m.ratio), transformOrigin: left ? "0% 0%" : "100% 0%" } as object}
            >
              <View style={{ position: "absolute", [left ? "left" : "right"]: 0, top: 0, width: tier, transform: [{ scale: FLAG_W / tier }], transformOrigin: left ? "0% 0%" : "100% 0%" } as object}>
                <WavingFlag soft density={ui} market={m} width={tier} phase={r * 2 + side} anchor={left ? "left" : "right"} animated={r === front} />
              </View>
            </Squish>
          </View>
        );
      })}
      {/* 國名標籤：放在最近這一對旗子中間、同一列。款式①刻字木紋（杜杜龍 2026-12-02 選定）：沒有方框，字像刻在木地板上；點它開啟該國的安麗官方網站 */}
      <View pointerEvents="box-none" style={{ position: "absolute", left: (width - lw) / 2, width: lw, top: yb - Math.min(150, height * 0.42) + 17, alignItems: "center" }}>
        {cur ? (
          <Pressable accessibilityRole="link" accessibilityLabel={`${cur.name}安麗官方網站`} onPress={() => openSite(cur)} hitSlop={8} style={{ alignItems: "center", maxWidth: Math.max(120, lw - 190) }}>
            <Text numberOfLines={1} style={[engraved, { fontSize: Math.min(labelW ? 34 : 42, Math.floor((lw - 192 - 3 * cur.name.length) / (cur.name.length + 0.4))), letterSpacing: 3, color: "#5e3f12" }]}>{cur.name}</Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
              <Text style={{ fontSize: 17, fontWeight: "900", color: "#6a4a1a" }}>安麗官網</Text>
              <SvgXml xml={LINK_ICON} width={19} height={19} />
            </View>
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
