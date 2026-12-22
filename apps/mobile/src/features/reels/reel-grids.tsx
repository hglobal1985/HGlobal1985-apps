/**
 * 首頁短影音之間不定期穿插的四格（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：一整頁黑底，和短影音一樣往上滑就過去。
 * - 為你推薦：四張卡（系列、課程、別人公開的我的最愛清單），系列與課程有「訂閱」鈕（按了就生效，不再確認）；清單沒有訂閱機制，按鈕＝打開看。
 * - 課表與 EDM：當月中心課表（自己的中心優先，沒有就隨機一個中心）＋三張隨機 EDM，點了放大看（EdmLightbox，可左右滑四張）；
 *   每張下方都寫來自哪個中心（杜杜龍 2026-12-22）。
 * 版面（杜杜龍 2026-12-22：原本太貼底、被底部選單擋到）：照這一頁的實際高度算圖片大小，整組上下置中、上下留白，一定完整放進一個畫面。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { centerTitle } from "@/features/format";
import { textScale } from "@/lib/text-scale";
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
    // 標題與備註靠右（杜杜龍 2026-12-22：左上角是寰宇 logo，會疊在一起）。
    <View style={{ gap: 2, marginBottom: space.md, alignItems: "flex-end" }}>
      <AppText
        style={{
          textAlign: "right",
          color: WHITE,
          fontSize: 20,
          lineHeight: 26,
          fontWeight: "800",
        }}
      >
        {title}
      </AppText>
      <AppText style={{ color: DIM, fontSize: 13, lineHeight: 18, textAlign: "right" }}>{sub}</AppText>
    </View>
  );
}

const HEAD_H = 26 + 18 + space.md;
const PAD_TOP = space.xl;
const PAD_BOTTOM = space.xl;
/** 一頁四格的外框：上下置中、上下留白；量到寬度後把可用的寬高交給內容算圖片大小。 */
function Page({ height, topPad, children }: { height: number; topPad: number; children: (box: { w: number; rowH: number }) => React.ReactNode }) {
  const [w, setW] = useState(0);
  const inner = height - topPad - PAD_TOP - PAD_BOTTOM - HEAD_H;
  return (
    <View
      onLayout={(e) => setW(Math.floor(e.nativeEvent.layout.width) - space.md * 2)}
      style={{
        height,
        backgroundColor: "#000",
        justifyContent: "center",
        paddingHorizontal: space.md,
        paddingTop: topPad + PAD_TOP,
        paddingBottom: PAD_BOTTOM,
      }}
    >
      {w > 0 ? (
        <View style={{ width: "100%", maxWidth: 560, alignSelf: "center" }}>
          {children({
            w: Math.min(560, w),
            rowH: Math.max(120, (inner - space.sm) / 2),
          })}
        </View>
      ) : null}
    </View>
  );
}
/** 一格的寬度：兩欄並排。 */
const cellW = (w: number) => Math.floor((w - space.sm) / 2);

export function ReelPicksPage({ height, topPad }: { height: number; topPad: number }) {
  const { member } = useSession();
  const [items, setItems] = useState<ReelPick[] | null>(null);
  useEffect(() => {
    let off = false;
    api<{ items: ReelPick[] }>("GET", "/reels/picks").then(
      (r) => !off && setItems(r.items),
      () => !off && setItems([]),
    );
    return () => void (off = true);
  }, [member?.sub]);
  const toggle = async (p: ReelPick) => {
    if (!member) return void router.push({ pathname: "/me", params: { next: "/" } });
    try {
      const r = await api<{ subscribed: boolean }>("POST", `/${p.kind}-subscription`, { [p.kind]: p.key });
      setItems((x) => x?.map((y) => (y.kind === p.kind && y.key === p.key ? { ...y, subscribed: r.subscribed } : y)) ?? x);
      showFlash({
        icon: <Ionicons name={r.subscribed ? "notifications" : "notifications-off-outline"} size={FLASH_ICON - 3} color={r.subscribed ? "#E0A800" : "#8A8A8A"} />,
        title: r.subscribed ? "已訂閱" : "已取消訂閱",
        body: r.subscribed ? "有新課程上架會通知你" : "不會再收到通知",
      });
    } catch (e) {
      showFlash({
        icon: <Ionicons name="alert-circle-outline" size={FLASH_ICON - 3} color="#B3261E" />,
        title: "操作失敗",
        body: (e as Error).message,
      });
    }
  };
  return (
    <Page height={height} topPad={topPad}>
      {({ w, rowH }) => (
        <>
          <Head title="為你推薦" sub="訂閱後，有新課程上架會通知你" />
          {!items ? (
            <LoadingLadybug />
          ) : (
            <View style={styles.grid}>
              {items.map((p) => (
                <View key={`${p.kind}:${p.key}`} style={[styles.cell, { width: cellW(w), backgroundColor: "#1c1c1c" }]}>
                  <Pressable accessibilityRole="link" accessibilityLabel={p.title} onPress={() => router.push(p.href as never)}>
                    <View
                      style={{
                        width: "100%",
                        height: Math.max(48, Math.min(cellW(w), rowH - pickTextH())),
                        backgroundColor: "#2a2a2a",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      {p.imageUrl ? <Image source={{ uri: resolveUrl(p.imageUrl) }} resizeMode="cover" style={StyleSheet.absoluteFill} /> : p.kind === "list" ? <Ionicons name="list" size={44} color={DIM} /> : <ThumbFallback size={48} />}
                    </View>
                    <View style={{ padding: space.sm, gap: 2 }}>
                      {/* 標題區一律固定兩行高（杜杜龍 2026-12-22：不論字數，訂閱鈕位置才會每張一致），超過兩行用…。高度＝實際行高×2（至尊模式字放大時跟著變）。 */}
                      <View style={{ height: lineH(19) * 2, justifyContent: "flex-start" }}>
                        <AppText numberOfLines={2} style={{ color: WHITE, fontSize: 15, lineHeight: 19, fontWeight: "700" }}>
                          {p.title}
                        </AppText>
                      </View>
                      <View style={{ height: lineH(16) }}>
                        <AppText numberOfLines={1} style={{ color: DIM, fontSize: 12, lineHeight: 16 }}>
                          {p.sub}
                        </AppText>
                      </View>
                    </View>
                  </Pressable>
                  <View
                    style={{
                      paddingHorizontal: space.sm,
                      paddingBottom: space.sm,
                    }}
                  >
                    {p.kind === "list" ? (
                      <Pressable accessibilityRole="button" onPress={() => router.push(p.href as never)} style={[styles.btn, { backgroundColor: "rgba(255,255,255,0.16)" }]}>
                        <AppText style={styles.btnText}>打開看</AppText>
                      </Pressable>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityState={{ selected: p.subscribed }}
                        accessibilityLabel={p.subscribed ? `已訂閱${p.title}，再按一下取消` : `訂閱${p.title}`}
                        onPress={() => void toggle(p)}
                        style={[
                          styles.btn,
                          {
                            backgroundColor: p.subscribed ? "rgba(255,255,255,0.16)" : "#0C603C",
                          },
                        ]}
                      >
                        <AppText style={styles.btnText}>{p.subscribed ? "已訂閱" : "訂閱"}</AppText>
                      </Pressable>
                    )}
                  </View>
                </View>
              ))}
            </View>
          )}
        </>
      )}
    </Page>
  );
}
/** 推薦卡圖片以外的高度：兩行標題＋一行副標＋訂閱鈕＋留白。 */
const pickTextH = () => lineH(19) * 2 + lineH(16) + 2 + space.sm * 2 + 36 + space.sm;
/** EDM 卡圖片以外的高度：中心名稱＋標題兩行。 */
const edmTextH = () => lineH(18) + lineH(16) + 4;
/** 文字實際行高（全站字體倍數、至尊模式放大後；和 lib/global-scale.ts 同一個倍數）。 */
const lineH = (lh: number) => Math.round(lh * textScale());

export function ReelEdmPage({ height, topPad }: { height: number; topPad: number }) {
  const { member } = useSession();
  const [items, setItems] = useState<ReelEdmCard[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    api<{ items: ReelEdmCard[] }>("GET", `/reels/edm-grid?center=${encodeURIComponent(member?.center ?? "")}`).then(
      (r) => !off && setItems(r.items),
      () => !off && setItems([]),
    );
    return () => void (off = true);
  }, [member?.center]);
  return (
    <>
      <Page height={height} topPad={topPad}>
        {({ w, rowH }) => (
          <>
            <Head title="本月課表與活動" sub="點一下放大看" />
            {!items ? (
              <LoadingLadybug />
            ) : (
              <View style={styles.grid}>
                {items.map((x, i) => (
                  <Pressable key={x.key} accessibilityRole="imagebutton" accessibilityLabel={`${x.center ? `${centerTitle(x.center)}　` : ""}${x.title || "活動海報"}`} onPress={() => setOpen(i)} style={[styles.cell, { width: cellW(w), backgroundColor: "#1c1c1c" }]}>
                    <View
                      style={{
                        width: "100%",
                        height: Math.max(60, Math.min((cellW(w) * 4) / 3, rowH - edmTextH())),
                        backgroundColor: "#2a2a2a",
                      }}
                    >
                      <Image source={{ uri: resolveUrl(x.url) }} resizeMode="cover" style={StyleSheet.absoluteFill} />
                      {x.kind === "schedule" ? (
                        <View
                          style={{
                            position: "absolute",
                            top: space.xs,
                            left: space.xs,
                            backgroundColor: "#0C603C",
                            borderRadius: 4,
                            paddingHorizontal: 6,
                          }}
                        >
                          <AppText
                            style={{
                              color: WHITE,
                              fontSize: 12,
                              lineHeight: 18,
                              fontWeight: "700",
                            }}
                          >
                            本月課表
                          </AppText>
                        </View>
                      ) : null}
                    </View>
                    {/* 下方：來自哪個中心（和課表一樣）＋活動名稱。 */}
                    <View style={{ paddingHorizontal: space.xs, paddingVertical: 2, height: edmTextH(), overflow: "hidden" }}>
                      <AppText
                        numberOfLines={1}
                        style={{
                          color: WHITE,
                          fontSize: 13,
                          lineHeight: 18,
                          fontWeight: "700",
                        }}
                      >
                        {x.center ? centerTitle(x.center) : x.title}
                      </AppText>
                      <AppText numberOfLines={1} style={{ color: DIM, fontSize: 12, lineHeight: 16 }}>
                        {x.kind === "schedule" ? "本月課表" : x.title || "活動"}
                      </AppText>
                    </View>
                  </Pressable>
                ))}
              </View>
            )}
          </>
        )}
      </Page>
      {open != null && items?.[open] ? (
        <EdmLightbox
          uri={resolveUrl(items[open]!.url)}
          title={items[open]!.title}
          items={items.map((x) => ({
            uri: resolveUrl(x.url),
            title: x.center ? `${centerTitle(x.center)}　${x.title}` : x.title,
            date: x.date,
          }))}
          index={open}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.sm,
    justifyContent: "space-between",
  },
  cell: { borderRadius: radius.md, overflow: "hidden" },
  btn: {
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  btnText: { color: WHITE, fontSize: 14, lineHeight: 18, fontWeight: "700" },
});
