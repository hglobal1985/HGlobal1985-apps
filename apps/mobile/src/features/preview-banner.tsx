import { useEffect, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { api } from "@/api/client";
import { confirmSheet } from "@/features/confirm";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";

/**
 * 預覽版橫條（杜杜龍 2026-12-13，原理見 apps/launch/src/preview.ts）：
 * 正在看預覽版時，全站最上方一條橘色橫條「預覽版：這次要看什麼」＋「離開」；正式版完全不出現。
 * 修改紀錄（杜杜龍 2026-12-13）：橫條寫「預覽版：N 項修改」，點一下往下展開每一條修改的標題（＝這個預覽分支比正式版多的提交標題，舊的在前），再點一下收起。
 * 修改紀錄很多時（杜杜龍 2026-12-13「電腦版太長無法捲動」）：展開的清單最高＝視窗高度六成，超過就在清單裡上下捲動（滑鼠滾輪、手指都可）。
 * 只在網頁版有預覽版（同一個網址、靠 cookie 切換）；離開＝打開 /preview/off。
 */
/** 預覽版備註寫這句＝內容已全部上線（和 CLAUDE.md、docs/rules/performance-ops.md 的上線流程對應，不可改字）。 */
const PREVIEW_ALL_LIVE = "已全部上線";

/** 這個分頁還沒自動離開過預覽模式＝true（並記下來）；瀏覽器不讓存就不自動離開，寧可留在預覽也不要一直重新整理。 */
function leaveOnce(): boolean {
  try {
    const at = Number(sessionStorage.getItem("hg:preview-left") ?? 0);
    if (Date.now() - at < 10 * 60_000) return false;
    sessionStorage.setItem("hg:preview-left", String(Date.now()));
    return true;
  } catch {
    return false;
  }
}

export function PreviewBanner() {
  const { c } = useTheme();
  const [info, setInfo] = useState<{ branch: string; note: string; changes?: string[] } | null>(null);
  const [open, setOpen] = useState(false);
  const { height } = useWindowDimensions();
  useEffect(() => {
    if (Platform.OS !== "web") return;
    api<{ preview?: { branch: string; note: string; changes?: string[] } | null }>("GET", "/version")
      .then((r) => {
        // 預覽版的內容已經全部正式上線（杜杜龍 2026-12-17 回報「已經上線了，為何還顯示預覽版 13 項修改」）：
        // 上線後 AI 會把預覽版換成和正式版一樣、備註寫 PREVIEW_ALL_LIVE，這時自動離開預覽模式回到正式版，不用再按「離開」。
        // 同一個分頁只自動離開一次（2026-12-22：離開後又被判斷成預覽版，整站每 2 秒重新整理一次）：第二次還在就不再換頁，也不顯示橫條。
        if (r.preview && r.preview.note === PREVIEW_ALL_LIVE && !(r.preview.changes ?? []).length) return leaveOnce() ? void globalThis.location?.replace("/preview/off") : undefined;
        setInfo(r.preview ?? null);
      })
      .catch(() => undefined);
  }, []);
  if (!info) return null;
  const leave = async () => {
    if (await confirmSheet({ title: "離開預覽版", message: "回到正式版（一般使用者看到的畫面）。之後要再看預覽版，打開 learn.hglobal1985.com/preview 即可。", confirmLabel: "回到正式版" }))
      // 等確認面板關好（它關的時候會退一步瀏覽紀錄，會把同時發出的換頁取消掉；杜杜龍 2026-12-22「按離開沒有作用」）再換頁。
      setTimeout(() => globalThis.location?.assign("/preview/off"), 400);
  };
  const changes = info.changes ?? [];
  const title = changes.length ? `預覽版：${changes.length} 項修改` : `預覽版${info.note && info.note !== "-" ? `：${info.note}` : ""}`;
  return (
    <View style={[styles.wrap, { backgroundColor: c.warningSoft, borderBottomColor: c.warning }]}>
      <View accessibilityRole="alert" style={styles.banner}>
        <Pressable accessibilityRole="button" accessibilityLabel={open ? "收起修改紀錄" : "看修改紀錄"} accessibilityState={{ expanded: open }} disabled={!changes.length} onPress={() => setOpen((v) => !v)} style={styles.head}>
          <Icon name="flask-outline" size={20} color={c.warning} />
          <AppText style={{ flexShrink: 1, fontWeight: "700" }} numberOfLines={1}>
            {title}
          </AppText>
          {changes.length ? <Icon name={open ? "chevron-up" : "chevron-down"} size={20} color={c.warning} /> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="離開預覽版" onPress={() => void leave()} style={[styles.endBtn, { backgroundColor: c.warning }]}>
          <AppText style={{ color: "#fff", fontWeight: "800" }}>離開</AppText>
        </Pressable>
      </View>
      {open ? (
        <ScrollView style={{ maxHeight: Math.max(160, Math.round(height * 0.6)) }} contentContainerStyle={styles.list}>
          {changes.map((t, i) => (
            <View key={i} style={styles.row}>
              <AppText style={{ fontWeight: "800", color: c.warning, minWidth: 22 }}>{`${i + 1}.`}</AppText>
              <AppText style={{ flex: 1 }}>{t}</AppText>
            </View>
          ))}
        </ScrollView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { borderBottomWidth: 2 },
  banner: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
  head: { flex: 1, minHeight: 44, flexDirection: "row", alignItems: "center", gap: space.sm },
  list: { paddingHorizontal: space.md, paddingBottom: space.sm, gap: 6 },
  row: { flexDirection: "row", gap: 6 },
  endBtn: { minHeight: 40, paddingHorizontal: space.md, borderRadius: 20, justifyContent: "center" },
});
