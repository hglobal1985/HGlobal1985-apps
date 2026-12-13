import { useEffect, useState } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";

/**
 * 預覽版橫條（杜杜龍 2026-12-13，原理見 apps/launch/src/preview.ts）：
 * 正在看預覽版時，全站最上方一條橘色橫條「預覽版：這次要看什麼」＋「離開」；正式版完全不出現。
 * 只在網頁版有預覽版（同一個網址、靠 cookie 切換）；離開＝打開 /preview/off。
 */
export function PreviewBanner() {
  const { c } = useTheme();
  const [info, setInfo] = useState<{ branch: string; note: string } | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    api<{ preview?: { branch: string; note: string } | null }>("GET", "/version")
      .then((r) => setInfo(r.preview ?? null))
      .catch(() => undefined);
  }, []);
  if (!info) return null;
  const leave = async () => {
    if (await confirmSheet({ title: "離開預覽版", message: "回到正式版（一般使用者看到的畫面）。之後要再看預覽版，打開 learn.hglobal1985.com/preview 即可。", confirmLabel: "回到正式版" }))
      globalThis.location?.assign("/preview/off");
  };
  return (
    <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: c.warningSoft, borderBottomColor: c.warning }]}>
      <Icon name="flask-outline" size={20} color={c.warning} />
      <AppText style={{ flex: 1, fontWeight: "700" }} numberOfLines={2}>
        預覽版{info.note && info.note !== "-" ? `：${info.note}` : ""}
      </AppText>
      <Pressable accessibilityRole="button" accessibilityLabel="離開預覽版" onPress={() => void leave()} style={[styles.endBtn, { backgroundColor: c.warning }]}>
        <AppText style={{ color: "#fff", fontWeight: "800" }}>離開</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm, borderBottomWidth: 2 },
  endBtn: { minHeight: 40, paddingHorizontal: space.md, borderRadius: 20, justifyContent: "center" },
});
