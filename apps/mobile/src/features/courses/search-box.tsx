import { trackFeature } from "@/lib/feature-track";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState, type ElementRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, TextInput, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { VoiceMic } from "./voice-mic";
import { useVoice } from "@/features/elder/use-voice";
import { flashText } from "@/ui/flash-notice";
import { minTouch, radius, space, type } from "@/theme/tokens";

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
          <TextInput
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
  useEffect(() => {
    if (open) trackFeature("search");
    Animated.timing(w, { toValue: open ? Math.max(rowWidth, collapsedWidth) : collapsedWidth, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [open, rowWidth, collapsedWidth, w]);
  return (
    <Animated.View style={[styles.box, { width: collapsedWidth ? w : undefined, borderColor: open ? c.accent : c.border, backgroundColor: c.surface, opacity: collapsedWidth ? 1 : 0 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="搜尋" onPress={() => input.current?.focus()} style={styles.icon}>
        <Ionicons name="search" size={22} color={open ? c.accentText : c.text} />
      </Pressable>
      <TextInput
        ref={input}
        value={value}
        onFocus={onOpen}
        onBlur={() => !value && onClose()}
        onChangeText={onChange}
        placeholder={open ? "主講人、獎銜、系列、章節、日期" : "搜尋主講人、章節…"}
        placeholderTextColor={c.textMuted}
        accessibilityLabel="搜尋課程"
        returnKeyType="search"
        autoCorrect={false}
        style={[styles.input, type.body, { color: c.text }, { outlineStyle: "none" } as object]}
      />
      {open || value ? <VoiceMic onText={(t) => (onOpen(), onChange(t))} onUnsupported={() => input.current?.focus()} /> : null}
      {open || value ? (
        <Pressable accessibilityRole="button" accessibilityLabel="清除搜尋並收起" onPress={() => (onChange(""), input.current?.blur(), onClose())} hitSlop={6} style={styles.icon}>
          <Ionicons name="close-circle" size={22} color={c.textMuted} />
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/**
 * 手機直式的搜尋欄（杜杜龍 2026-12-06）：一直展開、佔滿一整列剩下的寬度，沒有 ✕。
 * 平常左邊是放大鏡；點進去（輸入中）放大鏡變成麥克風，按麥克風＝整列變成音波偵測框（說話時音波跟著聲音高低跳動），按一下停止，
 * 回到輸入框，聽到的字已經填在裡面，可以再用鍵盤修改關鍵詞。語音辨識與至尊模式共用 `useVoice`。
 */
export function SearchField({ onOpen, value, onChange, open, onVoice }: { open: boolean; onOpen: () => void; onClose?: () => void; value: string; onChange: (v: string) => void; /** 語音聆聽中：回報「正在聽」與目前聽到的字，讓第二列即時顯示。 */ onVoice?: (v: { on: boolean; text: string }) => void }) {
  const { c } = useTheme();
  const input = useRef<ElementRef<typeof TextInput>>(null);
  const base = useRef(""); // 開始說話時輸入框已有的字：說的字接在後面
  const voice = useVoice((text) => {
    setHeard(text);
    onChange((base.current ? base.current + " " : "") + text);
  });
  useEffect(() => {
    if (open) trackFeature("search");
  }, [open]);
  const [heard, setHeard] = useState("");
  useEffect(() => {
    onVoice?.({ on: voice.listening, text: heard });
    if (!voice.listening) setHeard("");
  }, [voice.listening, heard]); // eslint-disable-line react-hooks/exhaustive-deps
  const micPress = () => {
    if (voice.listening) return voice.stop();
    base.current = value.trim();
    onOpen();
    if (!voice.start()) {
      input.current?.focus();
      flashText("請按鍵盤上的麥克風說話");
    }
  };
  const showMic = open || voice.listening;
  return (
    <View style={[styles.field, { borderColor: open || voice.listening ? c.accent : c.border, backgroundColor: c.surface }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={voice.listening ? "停止語音搜尋" : showMic ? "用說的搜尋" : "搜尋"} onPress={showMic ? micPress : () => input.current?.focus()} style={[styles.icon, voice.listening && { backgroundColor: c.danger, borderRadius: 999 }]}>
        <Ionicons name={voice.listening ? "stop" : showMic ? "mic" : "search"} size={22} color={voice.listening ? "#fff" : showMic ? c.accentText : c.text} />
      </Pressable>
      {voice.listening ? (
        <Pressable accessibilityRole="button" accessibilityLabel="停止語音搜尋" onPress={voice.stop} style={styles.wave}>
          {voice.levels.map((l, i) => (
            <View key={i} style={{ width: 5, height: 4 + Math.round(l * 26), borderRadius: 3, backgroundColor: c.accent }} />
          ))}
        </Pressable>
      ) : (
        <TextInput
          ref={input}
          value={value}
          onFocus={onOpen}
          onChangeText={onChange}
          placeholder="搜尋主講人、獎銜、系列、章節、日期"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="搜尋課程"
          returnKeyType="search"
          autoCorrect={false}
          style={[styles.input, type.body, { color: c.text }, { outlineStyle: "none" } as object]}
        />
      )}
    </View>
  );
}
