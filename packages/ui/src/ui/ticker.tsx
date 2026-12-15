import { useEffect, useRef, useState } from "react";
import { NativeScrollEvent, NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";
import { elderTextScale } from "@/lib/elder-mode";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";
import { radius, space } from "@/theme/tokens";
import { Icon } from "./icon";
import { AppText } from "./text";

const ROW_BASE = 58; // 每則公告一格的高度（最多兩行字；2026-12-15 字放大成 headline 後加高）
const DEFAULT_EVERY = 4000; // 自動輪播間隔（預設；實際由「設定 > APP 數值設定」帶入）
const DEFAULT_PAUSE = 8000; // 手指滑過之後暫停自動輪播的時間（預設）

/** 一個字大約多寬（以字級為單位）：中文、全形≈1，英文數字≈0.58。 */
const charEm = (ch: string) => (/[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFF60\u3000-\u303F]/.test(ch) ? 1 : 0.58);
/**
 * 公告文字自動縮小（杜杜龍 2026-12-15「公告要完整顯示所有文字，自動縮小字體、自動縮小行高」）：
 * 從 17 號字開始往下試，模擬換行算出要幾行，塞得進一格高度（ROW）就用那個字級，行高＝字級 × 1.2；最小 9 號。
 * 畫字時全站還會再乘「平板倍數 × 至尊字體倍數」，所以寬高都先乘上 k 再比較。
 */
function fitText(text: string, w: number, k: number, ROW: number): { fs: number; lh: number; lines: number } {
  for (let fs = 17; fs >= 9; fs -= 0.5) {
    const lh = Math.round(fs * 1.2);
    const maxLines = Math.max(1, Math.floor(ROW / (lh * k)));
    let lines = 1;
    let cur = 0;
    for (const ch of text) {
      if (ch === "\n") {
        lines++;
        cur = 0;
        continue;
      }
      const cw = charEm(ch) * fs * k;
      if (cur + cw > w - 4) {
        lines++;
        cur = cw;
      } else cur += cw;
    }
    if (lines <= maxLines) return { fs, lh, lines: maxLines };
  }
  return { fs: 9, lh: 11, lines: Math.max(1, Math.floor(ROW / (11 * k))) };
}

/**
 * 首頁跑馬燈：多則公告自動上下滾動輪流播放，也可以用手指上下滑動快速查看。
 * 只有一則時不捲動。接在最後多放一份第一則，捲到底後無縫跳回第一則。
 */
export function Ticker({ items, onClose, onPress, everyMs = DEFAULT_EVERY, pauseMs = DEFAULT_PAUSE }: { items: string[]; onClose?: () => void; /** 點一下公告（首頁：有權限的人直接修改點到的那則，其他人看完整公告清單）；i＝點到第幾則。 */ onPress?: (i: number) => void; everyMs?: number; pauseMs?: number }) {
  const { scheme } = useTheme();
  // 亮眼配色（杜杜龍 2026-12-15「公告區塊顏色配置要更亮眼明顯」）；字放大（headline 17）、置中對齊（杜杜龍 2026-12-15）：網站標準亮黃底＋橘色粗框＋深咖啡粗體字，喇叭放在橘色圓底裡。
  const bg = scheme === "dark" ? "#F5C518" : "#FFD43B";
  const fg = scheme === "dark" ? "#2A1D00" : "#4A2E00";
  const edge = "#F08C00";
  const ref = useRef<ScrollViewInstance | null>(null);
  const index = useRef(0);
  const pausedUntil = useRef(0);
  const [, force] = useState(0);
  const [w, setW] = useState(0); // 文字區的寬度（量到才算自動縮字）
  const k = UI_SCALE * elderTextScale();
  // 至尊模式（杜杜龍 2026-12-15）：一格的高度跟著至尊字體倍數加高（最多兩倍），公告字才不會為了塞進固定高度而縮得比其他字小。
  const ROW = Math.round(ROW_BASE * Math.min(2, Math.max(1, elderTextScale())));
  const loop = items.length > 1;
  const rows = loop ? [...items, items[0]] : items;

  const goto = (i: number, animated: boolean) => {
    index.current = i;
    ref.current?.scrollTo({ y: i * ROW, animated });
  };

  useEffect(() => {
    index.current = 0;
    ref.current?.scrollTo({ y: 0, animated: false });
    if (!loop) return;
    const t = setInterval(() => {
      if (Date.now() < pausedUntil.current) return;
      const next = index.current + 1;
      goto(next, true);
      if (next >= items.length) setTimeout(() => goto(0, false), 600); // 到了複製的第一則：動畫結束後無縫跳回
    }, everyMs);
    return () => clearInterval(t);
  }, [items.join("\u0001"), everyMs]); // eslint-disable-line react-hooks/exhaustive-deps

  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settle = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.y / ROW);
    index.current = i;
    if (loop && i >= items.length) goto(0, false);
    force((n) => n + 1);
  };

  if (!items.length) return null;
  return (
    <View style={[styles.box, { height: ROW + 4, backgroundColor: bg, borderColor: edge }]} accessibilityRole="text" accessibilityLabel={`公告：${items.join("；")}`}>
      <View style={[styles.badge, { backgroundColor: edge }]}>
        <Icon name="megaphone" size={18} color="#FFFFFF" />
      </View>
      <ScrollView
        ref={ref}
        style={[styles.scroll, { height: ROW }]}
        onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width))}
        showsVerticalScrollIndicator={false}
        scrollEnabled={loop}
        snapToInterval={ROW}
        decelerationRate="fast"
        disableIntervalMomentum
        nestedScrollEnabled
        onScrollBeginDrag={() => (pausedUntil.current = Date.now() + pauseMs)}
        onMomentumScrollEnd={settle}
        onScrollEndDrag={(e) => {
          pausedUntil.current = Date.now() + pauseMs;
          if (!e.nativeEvent.velocity?.y) settle(e);
        }}
        scrollEventThrottle={32}
        onScroll={(e) => {
          // 網頁版不一定會送出「滑動結束」事件，所以停止滑動 0.2 秒後自己結算位置。
          const y = e.nativeEvent.contentOffset.y;
          if (idle.current) clearTimeout(idle.current);
          idle.current = setTimeout(() => {
            index.current = Math.round(y / ROW);
            if (loop && index.current >= items.length) goto(0, false);
          }, 200);
        }}
      >
        {rows.map((text, i) => {
          const f = w ? fitText(text, w, k, ROW) : { fs: 17, lh: 20, lines: 2 };
          return (
            <Pressable key={`${i}-${text}`} accessibilityRole={onPress ? "button" : undefined} disabled={!onPress} onPress={() => onPress?.(i % items.length)} style={[styles.row, { height: ROW }]}>
              <AppText variant="headline" numberOfLines={f.lines} style={{ color: fg, fontWeight: "800", textAlign: "center", fontSize: f.fs, lineHeight: f.lh }}>
                {text}
              </AppText>
            </Pressable>
          );
        })}
      </ScrollView>
      {onClose ? (
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="關閉公告" hitSlop={8} style={styles.close}>
          <Icon name="close" size={30} color={fg} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, borderRadius: radius.md, borderWidth: 2 },
  badge: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  scroll: { flex: 1 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginRight: -space.sm, alignSelf: "flex-start", marginTop: -space.xs },
  row: { justifyContent: "center" },
});
