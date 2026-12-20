import { trackFeature } from "@/lib/feature-track";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback, useEffect, useRef, useState, type ElementRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { VoiceMic } from "./voice-mic";
import { AppText } from "@/ui/text";
import { useVoice } from "@/features/elder/use-voice";
import { flashText } from "@/ui/flash-notice";
import { minTouch, radius, space, type } from "@/theme/tokens";
import { NO_AUTOFILL } from "@/lib/no-autofill";

/** 收起來時只有一顆放大鏡（寬 minTouch）。 */
export const SEARCH_ICON_W = minTouch;

/**
 * 全部課程的搜尋框：收起來只有一個放大鏡圖示；點一下，輸入框從左邊向右伸展到整列寬度（動畫），
 * 並自動叫出鍵盤。右邊的 ✕ 清除文字並收起。放在列的最左邊（絕對定位蓋在分類下拉左側的空位上）。
 */
export function SearchBox({ open, onOpen, onClose, value, onChange, rowWidth }: { open: boolean; onOpen: () => void; onClose: () => void; value: string; onChange: (v: string) => void; rowWidth: number }) {
  const { c } = useTheme();
  const w = useRef(new Animated.Value(SEARCH_ICON_W)).current;
  const input = useRef<ElementRef<typeof TextInput>>(null);
  useEffect(() => {
    if (open) trackFeature("search");
    Animated.timing(w, { toValue: open ? Math.max(rowWidth, SEARCH_ICON_W) : SEARCH_ICON_W, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => {
      if (open) input.current?.focus();
    });
  }, [open, rowWidth, w]);
  return (
    <Animated.View style={[styles.box, { width: w, borderColor: open ? c.accent : c.border, backgroundColor: c.surface }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={open ? "搜尋" : "開啟搜尋"} onPress={open ? () => input.current?.focus() : onOpen} style={styles.icon}>
        <Ionicons name="search" size={22} color={open ? c.accentText : c.text} />
      </Pressable>
      {open ? (
        <>
          <TextInput {...NO_AUTOFILL}
            ref={input}
            value={value}
            onChangeText={onChange}
            placeholder="主講人、獎銜、系列、章節、日期"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="搜尋課程"
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.input, type.body, { color: c.text }, { outlineStyle: "none" } as object]}
          />
          <VoiceMic onText={onChange} onUnsupported={() => input.current?.focus()} />
          <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋並收起" onPress={onClose} hitSlop={6} style={styles.icon}>
            <Ionicons name="close-circle" size={22} color={c.textMuted} />
          </Pressable>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  box: { position: "absolute", left: 0, bottom: 0, height: minTouch, borderWidth: 1, borderRadius: radius.md, flexDirection: "row", alignItems: "center", overflow: "hidden", zIndex: 5 },
  field: { flex: 1, minWidth: 0, height: minTouch, borderWidth: 1, borderRadius: radius.md, flexDirection: "row", alignItems: "center", overflow: "hidden" },
  wave: { flex: 1, height: minTouch - 2, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5 },
  icon: { width: minTouch - 2, height: minTouch - 2, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minWidth: 0, height: minTouch - 2, paddingHorizontal: space.xs },
});

/**
 * 寬版（平板、手機橫放）的搜尋框（杜杜龍 2026-11-18）：平常展開在列的左邊（有輸入欄、可直接點）；點進去時動畫向右伸長，
 * 蓋住右邊的分類與模式按鈕；清空並按 ✕（或失去焦點且沒有文字）就縮回原寬度。
 * 絕對定位蓋在列上，collapsedWidth＝列內留給它的寬度、rowWidth＝整列寬度。
 */
export function InlineSearch({ open, onOpen, onClose, value, onChange, collapsedWidth, rowWidth }: { open: boolean; onOpen: () => void; onClose: () => void; value: string; onChange: (v: string) => void; collapsedWidth: number; rowWidth: number }) {
  const { c } = useTheme();
  const w = useRef(new Animated.Value(collapsedWidth)).current;
  const input = useRef<ElementRef<typeof TextInput>>(null);
  const micOn = useRef(false);
  const valueRef = useRef(value);
  valueRef.current = value;
  const micActive = useCallback((on: boolean) => void (micOn.current = on), []);
  useEffect(() => {
    if (open) trackFeature("search");
    Animated.timing(w, { toValue: open ? Math.max(rowWidth, collapsedWidth) : collapsedWidth, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [open, rowWidth, collapsedWidth, w]);
  return (
    <Animated.View style={[styles.box, { width: collapsedWidth ? w : undefined, borderColor: open ? c.accent : c.border, backgroundColor: c.surface, opacity: collapsedWidth ? 1 : 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="搜尋" onPress={() => input.current?.focus()} style={styles.icon}>
        <Ionicons name="search" size={22} color={open ? c.accentText : c.text} />
      </Pressable>
      <TextInput {...NO_AUTOFILL}
        ref={input}
        value={value}
        onFocus={onOpen}
        // 失去焦點且沒有文字才收起；但若是按了麥克風（iPad 點按鈕會先讓輸入框失去焦點），不收起，否則麥克風鈕還沒收到點擊就消失了（杜杜龍 2026-12-21）。
        onBlur={() => setTimeout(() => !micOn.current && !valueRef.current && onClose(), 250)}
        onChangeText={onChange}
        placeholder={open ? "主講人、獎銜、系列、章節、日期" : "搜尋主講人、章節…"}
        placeholderTextColor={c.textMuted}
        accessibilityLabel="搜尋課程"
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.input, type.body, { color: c.text }, { outlineStyle: "none" } as object]}
      />
      {open || value ? <VoiceMic onActive={micActive} onText={(t) => (onOpen(), onChange(t))} onUnsupported={() => input.current?.focus()} /> : null}
      {open || value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋並收起" onPress={() => (onChange(""), input.current?.blur(), onClose())} hitSlop={6} style={styles.icon}>
          <Ionicons name="close-circle" size={22} color={c.textMuted} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/**
 * 手機直式的語音搜尋（杜杜龍 2026-12-06）：第一列只有一顆按鈕（`SearchButton`：麥克風；聽的時候紅色停止鈕），
 * 搜尋的文字固定顯示在第二列（`SearchTextRow`：點文字可編輯修改、✕ 有文字時只清文字、空了再按就關閉搜尋，杜杜龍 2026-12-08），不會自動隱藏。
 * 語音辨識與至尊模式共用 `useVoice`；說的字接在原有文字後面。
 */
export function useSearchVoice({ value, onChange, onOpen }: { value: string; onChange: (v: string) => void; onOpen: () => void }) {
  const base = useRef(""); // 開始說話時已有的字：說的字接在後面
  const [focusTick, setFocusTick] = useState(0); // 辨識不支援時，請第二列輸入框取得焦點（改用鍵盤上的麥克風）
  const failed = () => {
    setFocusTick((n) => n + 1);
    flashText(/iPhone|iPad/.test(typeof navigator !== "undefined" ? navigator.userAgent ?? "" : "") ? "請點下方文字框，再按鍵盤上的麥克風說話" : "請按鍵盤上的麥克風說話");
  };
  const voice = useVoice((text) => onChange((base.current ? base.current + " " : "") + text), { noMeter: true, deferMs: 340, silenceMs: 1500, endOnFinal: true, onFail: failed });
  const press = () => {
    if (voice.listening) return voice.stop();
    base.current = value.trim();
    trackFeature("search");
    if (!voice.start()) {
      onOpen();
      failed();
      return;
    }
    setTimeout(onOpen, 360); // 切到單元模式、載入清單很重：等按鈕動畫放完再做，按下去才會立刻有反應
  };
  return { voice, press, focusTick };
}
export type SearchVoice = ReturnType<typeof useSearchVoice>;

/**
 * 第一列的搜尋按鈕（只有按鈕，沒有輸入欄；格式與右邊按鈕組一致：圖示＋9px 小字）。
 * 和右邊按鈕組每顆一樣寬、整列分散填滿螢幕寬度（杜杜龍 2026-12-08），與右邊按鈕組黏在一起。
 * **聽的時候（杜杜龍 2026-12-08 選方案三-B）**：按鈕不再伸長（以前伸長後右邊按鈕組一多，音波就被擠到看不到），
 * 改成同樣大小的紅色停止鈕＋外圈一圈圈擴散的「呼吸光環」＋「停止」字下方一排小音波；與右邊按鈕組分開一點，光環才看得到。
 */
export function SearchButton({ sv, active }: { sv: SearchVoice; active: boolean }) {
  const { c } = useTheme();
  const on = sv.voice.listening;
  const p = useRef(new Animated.Value(0)).current; // 0＝與右邊黏在一起、1＝分開一點（聽的時候）
  useEffect(() => {
    Animated.timing(p, { toValue: active ? 1 : 0, duration: 220, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }).start();
  }, [active, p]);
  const joined = !active; // 縮著時右側直角、無右框線，與右邊按鈕組連成一體
  return (
    <Animated.View style={{ flex: 1, minWidth: 44, marginRight: p.interpolate({ inputRange: [0, 1], outputRange: [0, space.sm] }), height: minTouch }}>
      {on ? <BreathRing color={c.dangerFill} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={on ? "停止語音搜尋" : "搜尋"}
        onPress={sv.press}
        style={{ flex: 1, alignItems: "center", justifyContent: "center", borderWidth: 1, borderRadius: radius.md, overflow: "hidden", backgroundColor: on ? c.dangerFill : c.surface, borderColor: on ? c.dangerFill : c.border, ...(joined ? { borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRightWidth: 0 } : null) }}
      >
        <View style={{ alignItems: "center", justifyContent: "center", gap: on ? 0 : 1 }}>
          <Ionicons name={on ? "stop" : "search-outline"} size={on ? 15 : 20} color={on ? "#fff" : c.text} />
          <AppText variant="caption" numberOfLines={1} style={{ fontSize: 9, lineHeight: 10, color: on ? "#fff" : c.textMuted, fontWeight: "700" }}>
            {on ? "停止" : "搜尋"}
          </AppText>
          {on ? <WaveBars count={7} height={10} width={3} gap={2} /> : null}
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** 停止鈕外圈的呼吸光環：一圈圈向外擴散、淡出（原生動畫執行緒，不重繪畫面）。不擋點擊。 */
function BreathRing({ color }: { color: string }) {
  const rings = useRef([new Animated.Value(0), new Animated.Value(0)]).current;
  useEffect(() => {
    const loops = rings.map((v, i) => {
      const loop = Animated.loop(Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: true }));
      const t = setTimeout(() => loop.start(), i * 700);
      return { loop, t };
    });
    return () => loops.forEach(({ loop, t }) => (clearTimeout(t), loop.stop()));
  }, [rings]);
  return (
    <>
      {rings.map((v, i) => (
        <Animated.View
          key={i}
          pointerEvents="none"
          style={{
            position: "absolute",
            left: 0,
            right: 0,
            top: 0,
            bottom: 0,
            borderRadius: radius.md,
            borderWidth: 3,
            borderColor: color,
            opacity: v.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
            transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.32] }) }],
          }}
        />
      ))}
    </>
  );
}

/** 聽的時候的音波高低動畫：每條自己循環上下跳（原生動畫執行緒，不重繪整個畫面，所以不卡）。 */
function WaveBars({ count = 9, height = 30, width = 5, gap = 5 }: { count?: number; height?: number; width?: number; gap?: number }) {
  const bars = useRef(Array.from({ length: count }, () => new Animated.Value(0.2))).current;
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const loops = bars.map((v, i) => {
      const d = 260 + ((i * 97) % 5) * 70;
      const hi = 0.55 + ((i * 37) % 5) * 0.11;
      const loop = Animated.loop(
        Animated.sequence([
          Animated.timing(v, { toValue: hi, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
          Animated.timing(v, { toValue: 0.2, duration: d, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      );
      timers.push(setTimeout(() => loop.start(), i * 60));
      return loop;
    });
    return () => (timers.forEach(clearTimeout), loops.forEach((l) => l.stop()));
  }, [bars]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap, height, flexShrink: 0 }}>
      {bars.map((v, i) => (
        <Animated.View key={i} style={{ width, height, borderRadius: width / 2, backgroundColor: "#fff", transform: [{ scaleY: v }] }} />
      ))}
    </View>
  );
}

/** 第二列的搜尋文字（固定顯示；點文字可編輯、左邊 ✕ 有文字時只清文字、空了再按就關閉搜尋；錄音中「請說話…」與辨識中的文字紅字，杜杜龍 2026-12-08）。 */
export function SearchTextRow({ sv, value, onChange, onClear }: { sv: SearchVoice; value: string; onChange: (v: string) => void; onClear: () => void }) {
  const { c } = useTheme();
  const input = useRef<ElementRef<typeof TextInput>>(null);
  useEffect(() => {
    if (sv.focusTick) input.current?.focus();
  }, [sv.focusTick]);
  const on = sv.voice.listening;
  return (
    <View style={[styles.field, { borderColor: c.accent, backgroundColor: c.surface, flex: undefined, width: "100%" }]}>
      {/* ✕ 放在左邊（杜杜龍 2026-12-08）。 */}
      <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋文字" onPress={() => (sv.voice.stop(), onClear())} hitSlop={6} style={styles.icon}>
        <Ionicons name="close-circle" size={22} color={c.textMuted} />
      </Pressable>
      <TextInput {...NO_AUTOFILL}
        ref={input}
        value={value}
        editable={!on}
        onChangeText={onChange}
        placeholder={on ? "請說話…" : "點這裡輸入或修改搜尋文字"}
        placeholderTextColor={on ? c.danger : c.textMuted} // 錄音中「請說話…」與正在辨識的文字都用紅字（不加粗）明顯提醒（杜杜龍 2026-12-08）
        accessibilityLabel="搜尋文字"
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.input, type.body, { color: on ? c.danger : c.text, paddingLeft: space.xs, paddingRight: space.md }, { outlineStyle: "none" } as object]}
      />
    </View>
  );
}
