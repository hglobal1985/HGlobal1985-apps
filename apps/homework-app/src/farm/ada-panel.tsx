/**
 * 遊戲式的「功能視窗」（亞達城風格，杜杜龍 2026-12-02）：按交誼廳的功能按鈕後，蓋住畫面中央的一個大視窗——
 * 上面一條標題緞帶＋右上角關閉鈕，內容放在視窗裡面、太長就在視窗裡捲動（不會超出畫面）。
 * 手機的返回手勢、瀏覽器上一頁＝關閉視窗（共用 useBackToClose）。
 */
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import { useBackToClose } from "@/lib/back-close";
import { useHideDock } from "./ada-dock";
import { Squish } from "./fx";
import { OutlinedLabel } from "./ada-dock";
import { INK } from "./util";


export function GamePanel({ open, title, onClose, children }: { open: boolean; title?: string; onClose: () => void; children: ReactNode }) {
  useBackToClose(onClose, open);
  useHideDock(open);
  if (!open) return null;
  return (
    <View style={[StyleSheet.absoluteFill, { zIndex: 60 }]}>
      <Pressable accessibilityLabel="關閉" onPress={onClose} style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(40,30,50,.55)" }]} />
      <View style={{ position: "absolute", left: 10, right: 10, top: 18, bottom: 14, backgroundColor: "#fffdf0", borderWidth: 4, borderColor: INK, borderTopLeftRadius: 26, borderTopRightRadius: 12, borderBottomRightRadius: 24, borderBottomLeftRadius: 12, overflow: "hidden" }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 8, backgroundColor: "#ffd23f", borderBottomWidth: 3, borderBottomColor: INK }}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ fontSize: 22, fontWeight: "900", color: INK }}>{title ?? ""}</Text>
          </View>
          <Squish onPress={onClose} accessibilityRole="button" accessibilityLabel="關閉視窗">
            <View style={{ alignItems: "center" }}>
              <View style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: "#ff6f91", borderWidth: 3, borderColor: "#b8345a", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 26, fontWeight: "900", color: "#fff", marginTop: -2 }}>✕</Text>
              </View>
              <OutlinedLabel size={11}>關閉</OutlinedLabel>
            </View>
          </Squish>
        </View>
        <ScrollView contentContainerStyle={{ padding: 12, gap: 10, paddingBottom: 24 }}>{children}</ScrollView>
      </View>
    </View>
  );
}
