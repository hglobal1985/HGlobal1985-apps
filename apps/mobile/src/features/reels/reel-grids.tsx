/**
 * 首頁短影音之間不定期穿插的四格（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：一整頁黑底，和短影音一樣往上滑就過去。
 * - 為你推薦：四張卡（系列、課程、別人公開的我的最愛清單），系列與課程有「訂閱」鈕（按了就生效，不再確認）；清單沒有訂閱機制，按鈕＝打開看。
 * - 課表與 EDM：當月中心課表（自己的中心優先，沒有就隨機一個中心）＋三張隨機 EDM，點了放大看（EdmLightbox，可左右滑四張）。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, resolveUrl, type ReelEdmCard, type ReelPick } from "@/api/client";
import { EdmLightbox } from "@/features/courses/lightbox";
import { useSession } from "@/state/session";
import { radius, space } from "@/theme/tokens";
import { AppText, LoadingLadybug, ThumbFallback } from "@/ui";
import { FLASH_ICON, showFlash } from "@/ui/flash-notice";
import { SafeImage as Image } from "@/ui/safe-image";

const WHITE = "#FFFFFF";
const DIM = "rgba(255,255,255,0.72)";

function Head({ title, sub }: { title: string; sub: string }) {
  return (
    <View style={{ gap: 2, marginBottom: space.md }}>
      <AppText style={{ color: WHITE, fontSize: 20, lineHeight: 26, fontWeight: "800" }}>{title}</AppText>
      <AppText style={{ color: DIM, fontSize: 13, lineHeight: 18 }}>{sub}</AppText>
    </View>
  );
}

/** 一頁四格的外框：上下置中，左右留白；比畫面窄時兩欄並排。 */
function Page({ height, children }: { height: number; children: React.ReactNode }) {
  return <View style={{ height, backgroundColor: "#000", justifyContent: "center", paddingHorizontal: space.md, paddingTop: 56, paddingBottom: space.lg }}>{children}</View>;
}

export function ReelPicksPage({ height }: { height: number }) {
  const { member } = useSession();
  const [items, setItems] = useState<ReelPick[] | null>(null);
  useEffect(() => {
    let off = false;
    api<{ items: ReelPick[] }>("GET", "/reels/picks").then((r) => !off && setItems(r.items), () => !off && setItems([]));
    return () => void (off = true);
  }, [member?.sub]);
  const toggle = async (p: ReelPick) => {
    if (!member) return void router.push({ pathname: "/me", params: { next: "/" } });
    try {
      const r = await api<{ subscribed: boolean }>("POST", `/${p.kind}-subscription`, { [p.kind]: p.key });
      setItems((x) => x?.map((y) => (y.kind === p.kind && y.key === p.key ? { ...y, subscribed: r.subscribed } : y)) ?? x);
      showFlash({ icon: <Ionicons name={r.subscribed ? "notifications" : "notifications-off-outline"} size={FLASH_ICON - 3} color={r.subscribed ? "#E0A800" : "#8A8A8A"} />, title: r.subscribed ? "已訂閱" : "已取消訂閱", body: r.subscribed ? "有新課程上架會通知你" : "不會再收到通知" });
    } catch (e) {
      showFlash({ icon: <Ionicons name="alert-circle-outline" size={FLASH_ICON - 3} color="#B3261E" />, title: "操作失敗", body: (e as Error).message });
    }
  };
  return (
    <Page height={height}>
      <Head title="為你推薦" sub="訂閱後，有新課程上架會通知你" />
      {!items ? (
        <LoadingLadybug />
      ) : (
        <View style={styles.grid}>
          {items.map((p) => (
            <View key={`${p.kind}:${p.key}`} style={[styles.cell, { backgroundColor: "#1c1c1c" }]}>
              <Pressable accessibilityRole="link" accessibilityLabel={p.title} onPress={() => router.push(p.href as never)} style={{ flex: 1 }}>
                <View style={{ width: "100%", aspectRatio: 1, backgroundColor: "#2a2a2a", alignItems: "center", justifyContent: "center" }}>
                  {p.imageUrl ? <Image source={{ uri: resolveUrl(p.imageUrl) }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : p.kind === "list" ? <Ionicons name="list" size={44} color={DIM} /> : <ThumbFallback size={48} />}
                </View>
                <View style={{ padding: space.sm, gap: 2 }}>
                  <AppText numberOfLines={2} style={{ color: WHITE, fontSize: 15, lineHeight: 19, fontWeight: "700" }}>{p.title}</AppText>
                  <AppText numberOfLines={1} style={{ color: DIM, fontSize: 12, lineHeight: 16 }}>{p.sub}</AppText>
                </View>
              </Pressable>
              <View style={{ paddingHorizontal: space.sm, paddingBottom: space.sm }}>
                {p.kind === "list" ? (
                  <Pressable accessibilityRole="button" onPress={() => router.push(p.href as never)} style={[styles.btn, { backgroundColor: "rgba(255,255,255,0.16)" }]}>
                    <AppText style={styles.btnText}>打開看</AppText>
                  </Pressable>
                ) : (
                  <Pressable accessibilityRole="button" accessibilityState={{ selected: p.subscribed }} accessibilityLabel={p.subscribed ? `已訂閱${p.title}，再按一下取消` : `訂閱${p.title}`} onPress={() => void toggle(p)} style={[styles.btn, { backgroundColor: p.subscribed ? "rgba(255,255,255,0.16)" : "#0C603C" }]}>
                    <AppText style={styles.btnText}>{p.subscribed ? "已訂閱" : "訂閱"}</AppText>
                  </Pressable>
                )}
              </View>
            </View>
          ))}
        </View>
      )}
    </Page>
  );
}

export function ReelEdmPage({ height }: { height: number }) {
  const { member } = useSession();
  const [items, setItems] = useState<ReelEdmCard[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    api<{ items: ReelEdmCard[] }>("GET", `/reels/edm-grid?center=${encodeURIComponent(member?.center ?? "")}`).then((r) => !off && setItems(r.items), () => !off && setItems([]));
    return () => void (off = true);
  }, [member?.center]);
  return (
    <Page height={height}>
      <Head title="本月課表與活動" sub="點一下放大看" />
      {!items ? (
        <LoadingLadybug />
      ) : (
        <View style={styles.grid}>
          {items.map((x, i) => (
            <Pressable key={x.key} accessibilityRole="imagebutton" accessibilityLabel={x.title || "活動海報"} onPress={() => setOpen(i)} style={[styles.cell, { backgroundColor: "#1c1c1c" }]}>
              <View style={{ width: "100%", aspectRatio: 3 / 4, backgroundColor: "#2a2a2a" }}>
                <Image source={{ uri: resolveUrl(x.url) }} resizeMode="cover" style={StyleSheet.absoluteFill} />
                {x.kind === "schedule" ? (
                  <View style={{ position: "absolute", top: space.xs, left: space.xs, backgroundColor: "#0C603C", borderRadius: 4, paddingHorizontal: 6 }}>
                    <AppText style={{ color: WHITE, fontSize: 12, lineHeight: 18, fontWeight: "700" }}>本月課表</AppText>
                  </View>
                ) : null}
              </View>
              {x.title ? <AppText numberOfLines={1} style={{ color: WHITE, fontSize: 13, lineHeight: 18, fontWeight: "600", padding: space.xs }}>{x.title}</AppText> : null}
            </Pressable>
          ))}
        </View>
      )}
      {open != null && items?.[open] ? <EdmLightbox uri={resolveUrl(items[open]!.url)} title={items[open]!.title} items={items.map((x) => ({ uri: resolveUrl(x.url), title: x.title, date: x.date }))} index={open} onClose={() => setOpen(null)} /> : null}
    </Page>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, justifyContent: "space-between" },
  cell: { width: "48.5%", borderRadius: radius.md, overflow: "hidden" },
  btn: { height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  btnText: { color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "700" },
});
