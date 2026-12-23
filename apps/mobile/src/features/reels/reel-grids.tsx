/**
 * 首頁短影音之間不定期穿插的四格（杜杜龍 2026-12-21，規則見 docs/rules/reels-home.md）：一整頁黑底，和短影音一樣往上滑就過去。
 * - 為你推薦：四張卡（系列、課程、別人公開的我的最愛清單），系列與課程有「訂閱」鈕（按了就生效，不再確認）；清單沒有訂閱機制，按鈕＝打開看。
 * - 課表與 EDM：第一格＝隨機兩個中心的當月課表上下並排（杜杜龍 2026-12-22）＋三張隨機 EDM，點了放大看（EdmLightbox，可左右滑全部）；
 *   每張下方都寫來自哪個中心（杜杜龍 2026-12-22）。
 * 版面（杜杜龍 2026-12-22：原本太貼底、被底部選單擋到）：照這一頁的實際高度算圖片大小，整組上下置中、上下留白，一定完整放進一個畫面。
 */
import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { openTab } from "@/lib/open-tab";
import { useEffect, useState } from "react";
import { centerShort, centerTitle } from "@/features/format";
import { textScale } from "@/lib/text-scale";
import { Pressable, StyleSheet, View } from "react-native";
import { api, resolveUrl, type ReelEdmCard, type ReelPick } from "@/api/client";
import { EdmLightbox } from "@/features/courses/lightbox";
import { useSession } from "@/state/session";
import { radius, space } from "@/theme/tokens";
import { AppText, LoadingLadybug, ThumbFallback } from "@/ui";
import { FLASH_ICON, showFlash } from "@/ui/flash-notice";
import { SafeImage as Image } from "@/ui/safe-image";
import { SoftBackdrop, useSoftInfo } from "@/ui/soft-backdrop";

const WHITE = "#FFFFFF";
const DIM = "rgba(255,255,255,0.72)";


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
        // 原本標題的位置留白（杜杜龍 2026-12-22 拿掉標題與備註小字），避開左上角寰宇 logo。
        paddingTop: topPad + PAD_TOP + HEAD_H,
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
/** 四格的圖（杜杜龍 2026-12-22）：一律照原比例完整顯示整張、不裁切，後面襯同一張圖的超級模糊（全站共用的 SoftBackdrop）。 */
function WholeImage({ uri }: { uri: string }) {
  const info = useSoftInfo(uri);
  return (
    <>
      <SoftBackdrop uri={uri} info={info} />
      <Image source={{ uri }} resizeMode="contain" style={StyleSheet.absoluteFill} />
    </>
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
    if (!member) return void openTab({ pathname: "/me", params: { next: "/" } });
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
                        height: Math.max(48, Math.min((cellW(w) * 4) / 3, rowH - pickTextH())),
                        backgroundColor: "#2a2a2a",
                        alignItems: "center",
                        justifyContent: "center",
                        overflow: "hidden",
                      }}
                    >
                      {p.imageUrl ? <WholeImage uri={resolveUrl(p.imageUrl)} /> : p.kind === "list" ? <Ionicons name="list" size={44} color={DIM} /> : <ThumbFallback size={48} />}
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

const cardLabel = (x: { center: string; title: string }) => `${x.center ? `${centerTitle(x.center)}　` : ""}${x.title || "活動海報"}`;
/** 兩個中心寫在同一行（上面那張在前）；兩個名字太長放不下時改用簡稱。 */
const pairTitle = (a: string, b: string) => {
  const full = `${centerTitle(a)}、${centerTitle(b)}`;
  return full.length > 12 ? `${centerShort(a)}、${centerShort(b)}` : full;
};

export function ReelEdmPage({ height, topPad }: { height: number; topPad: number }) {
  const [items, setItems] = useState<ReelEdmCard[] | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  useEffect(() => {
    let off = false;
    api<{ items: ReelEdmCard[] }>("GET", "/reels/edm-grid").then(
      (r) => !off && setItems(r.items),
      () => !off && setItems([]),
    );
    return () => void (off = true);
  }, []);
  // 放大看時可以左右滑的全部圖：課表那一格有兩張，照上下順序排
  const all = (items ?? []).flatMap((x) => (x.also ? [x, x.also] : [x]));
  const openCard = (key: string) => setOpen(all.findIndex((x) => x.key === key));
  return (
    <>
      <Page height={height} topPad={topPad}>
        {({ w, rowH }) => (
          <>
            {!items ? (
              <LoadingLadybug />
            ) : (
              <View style={styles.grid}>
                {items.map((x) => (
                  <Pressable key={x.key} accessibilityRole="imagebutton" accessibilityLabel={cardLabel(x)} onPress={() => openCard(x.key)} style={[styles.cell, { width: cellW(w), backgroundColor: "#1c1c1c" }]}>
                    <View
                      style={{
                        width: "100%",
                        height: Math.max(60, Math.min((cellW(w) * 4) / 3, rowH - edmTextH())),
                        backgroundColor: "#2a2a2a",
                        overflow: "hidden",
                      }}
                    >
                      {/* 課表：兩個中心上下各半，各自縮到完整放進去，點哪一張就放大哪一張。
                          活動：直式海報直接用海報；海報是橫式、又有自己設定的封面才用封面（後端決定）；點開看的都是整張海報。 */}
                      {x.also ? (
                        <View style={{ flex: 1, gap: 2 }}>
                          {[x, x.also].map((s) => (
                            <Pressable key={s.key} accessibilityRole="imagebutton" accessibilityLabel={cardLabel(s)} onPress={() => openCard(s.key)} style={{ flex: 1, overflow: "hidden" }}>
                              <WholeImage uri={resolveUrl(s.url)} />
                            </Pressable>
                          ))}
                        </View>
                      ) : (
                        <WholeImage uri={resolveUrl(x.coverUrl ?? x.url)} />
                      )}
                      {/* 圖上的綠色「本月課表」標籤已移除（杜杜龍 2026-12-22）：下方文字已經寫「本月課表」。 */}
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
                        {x.also ? pairTitle(x.center, x.also.center) : x.center ? centerTitle(x.center) : x.title}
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
      {open != null && all[open] ? (
        <EdmLightbox
          uri={resolveUrl(all[open]!.url)}
          title={all[open]!.title}
          items={all.map((x) => ({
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
