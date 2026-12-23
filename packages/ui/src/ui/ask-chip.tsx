import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useTheme } from "@/theme/theme";

/**
 * 「點名稱 → 旁邊冒出確認小膠囊 → 按膠囊才真的前往」的共用做法（杜杜龍 2026-12-10 統一成一個元件）。
 * 第一個用到的是課程清單分享者姓名旁的「認識他」（杜杜龍 2026-12-06）；留言附上的影片名稱旁的「前往」也用它。
 * 規則：名稱本身字小也沒關係（點擊範圍要夠）；點名稱只冒膠囊、不直接跳；約 3 秒沒點自動收起；再點一次名稱也收起。
 * 用法：`const ask = useAskChip();` 名稱的 onPress 用 `ask.toggle`，名稱右邊放 `{ask.open ? <AskChip … onPress={() => { ask.close(); 前往(); }} /> : null}`。
 */
export const ASK_CHIP_MS = 3000;

export function useAskChip(ms: number = ASK_CHIP_MS) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setOpen(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return { open, show: () => setOpen(true), toggle: () => setOpen((v) => !v), close: () => setOpen(false) };
}

/** 綠底白字的確認小膠囊（圖示＋兩三個字）：按了才真的前往。 */
export function AskChip({ icon, label, a11y, onPress }: { icon: ComponentProps<typeof Ionicons>["name"]; label: string; a11y?: string; onPress: () => void }) {
  const { c } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y ?? label}
      hitSlop={10}
      onPress={onPress}
      // 樣式與原本「認識他」一模一樣（高 17、圓角 9，綠底）。
      style={({ pressed }) => ({ height: 17, justifyContent: "center", flexDirection: "row", alignItems: "center", gap: 4, paddingVertical: 4, paddingHorizontal: 10, flexShrink: 0, borderRadius: 9, backgroundColor: c.accent, opacity: pressed ? 0.8 : 1 })}
    >
      <Ionicons name={icon} size={14} color={c.textOnAccent} />
      <Text numberOfLines={1} style={{ color: c.textOnAccent, fontWeight: "800", fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

/**
 * 浮在名稱右邊的確認小膠囊（杜杜龍 2026-12-21「要浮動在文字之上，不要推擠附近的文字」）：
 * 放在名稱外層 `<View style={{ position: "relative" }}>` 裡，名稱後面接 `{open ? <AskChipOver …/> : null}`；不佔排版位置。
 * 「認識他」、標籤的「去看看」都用這一個，不要另寫浮動樣式。
 */
export function AskChipOver(props: Parameters<typeof AskChip>[0]) {
  return (
    <View style={{ position: "absolute", left: "100%", top: 0, bottom: 0, marginLeft: 4, justifyContent: "center", zIndex: 3 }}>
      <AskChip {...props} />
    </View>
  );
}
