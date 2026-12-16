import { albumFolderId } from "@/lib/album-open";
import { ThumbDate, thumbDateOf } from "@/ui/thumb-duration";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createElement, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { api, resolveUrl, type CoverMediaItem, type CoverMediaKind, type CoverScope } from "@/api/client";
import { confirmDanger } from "@/features/confirm";
import { replaceAlbumPhoto } from "@/features/uploads/album-replace";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useFeature } from "@/lib/app-mode";
import { useThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, EmptyState } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { EdmLightbox, lightboxItem } from "@/features/courses/edm-viewer";

const NO_SCALE = Platform.OS === "web" ? ({ dataSet: { noScale: "" } } as object) : {};
const GAP = 6;
const COLS = 3;

/**
 * 相簿（杜杜龍 2026-11-21）：中心頁第一個分頁「相簿」，也用在系列、課程封面的照片管理。
 * 與封面輪播是同一份資料（cover_media）：這裡新增的照片與短片，會直接出現在封面輪播；管理者可上傳、整理順序、刪除。
 * 點照片開全螢幕看圖（可左右翻整本相簿）；點影片開播放視窗。
 */
export function CoverAlbum({ kind, ownerKey, title, items, canEdit, onChanged, scope, emptyHint, onMovePhoto, blocked }: { /** 不能放大看／播放的原因（非寰宇限制，杜杜龍 2026-12-16）：有值時點照片只跳一句話說明，不開大圖。 */ blocked?: string | null; /** 區塊相簿：有資料夾管理權限的人，每張照片右上角多一顆「移到資料夾」鈕（杜杜龍 2026-11-26）。 */ onMovePhoto?: (id: string) => void; kind: CoverMediaKind; ownerKey: string; title: string; items: CoverMediaItem[]; canEdit: boolean; onChanged: () => void; /** 中心的儲存區（cover＝封面編輯、edm＝EDM 分頁）；系列、課程不用給。 */ scope?: CoverScope; emptyHint?: string }) {
  const { c } = useTheme();
  const thumb = useThumb();
  // canEdit＝看的人的權限（兩種模式一樣傳）；要不要顯示排序／刪除等編輯小鈕由模式設定檔決定（至尊模式 adminEdit＝false）。
  // 「圖片資訊」驚嘆號只看權限，兩種模式都有（杜杜龍 2026-11-24 回報至尊模式少了驚嘆號）。
  const adminEdit = useFeature("adminEdit");
  const editUi = canEdit && adminEdit;
  const { config } = useUiConfig();
  const { member } = useSession();
  const infoOk = !!member?.courseRights?.all; // 超級管理者：任何相簿照片（含區塊照片、場景搜尋）都有「圖片資訊」驚嘆號
  const [w, setW] = useState(0);
  const [view, setView] = useState<string | null>(null); // 看哪張圖（照片編號）
  const [play, setPlay] = useState<CoverMediaItem | null>(null);
  const images = items.filter((x) => x.kind === "image");
  const tile = w ? Math.floor((w - GAP * (COLS - 1)) / COLS) : 0;
  const move = async (id: string, d: number) => {
    const ids = items.map((x) => x.id);
    const i = ids.indexOf(id);
    const j = i + d;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    try {
      await api("POST", "/admin/cover-media/order", { kind, key: ownerKey, ids, ...(scope ? { scope } : {}) });
      onChanged();
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  const remove = async (x: CoverMediaItem) => {
    if (!(await confirmDanger(x.kind === "video" ? "刪除影片" : "刪除照片", "確定刪除？刪除後無法復原。", "刪除"))) return;
    try {
      await api("DELETE", `/admin/cover-media/${x.id}`);
      onChanged();
      flashText("已刪除");
    } catch (e) {
      flashText((e as Error).message);
    }
  };
  // 綁定課程的 EDM 不能刪，只能更換照片（杜杜龍 2026-11-23）。
  const replace = (x: CoverMediaItem) => replaceAlbumPhoto(x.id, { maxSide: config.app.centerMaxSide, quality: config.app.centerQuality / 100 }, onChanged);
  return (
    <View style={{ gap: space.md }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {!items.length ? <EmptyState icon="images-outline" title={scope === "edm" ? "還沒有 EDM" : "還沒有照片"} body={editUi ? emptyHint ?? (scope === "edm" ? "按右下角「新增教材 › 上傳EDM」新增。" : undefined) : undefined} /> : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
        {items.map((x, i) => (
          // 已連結教材卡的 EDM 更醒目（杜杜龍 2026-12-09）：整張加粗綠框，下方一條實心綠色「學士帽＋可重播」橫條；點了直接開該課程卡。
          <View key={x.id} style={{ width: tile || "33%", height: tile ? (scope === "edm" ? Math.round((tile * 4) / 3) : tile) : 100, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.surfaceMuted, ...(x.courseId ? { borderWidth: 3, borderColor: c.accent } : {}) }}>
            <Pressable accessibilityRole="button" accessibilityLabel={x.courseId && !editUi ? `開啟課程：${x.courseTitle || ""}` : x.kind === "video" ? "播放影片" : "放大照片"} onPress={() => (x.courseId && !editUi ? router.push(`/course/${x.courseId}` as never) : blocked && !editUi ? flashText(blocked) : x.kind === "video" ? setPlay(x) : setView(x.id))} /* 綁定教材卡的 EDM：點了直接開那張課程卡，不放大（杜杜龍 2026-12-09）；編輯狀態仍可放大看 */ style={StyleSheet.absoluteFill}>
              {x.kind === "image" || x.posterUrl ? <Image source={{ uri: thumb(resolveUrl(x.kind === "video" ? x.posterUrl! : x.url), 480) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: "#222" }]} />}
              {x.kind === "video" ? (
                <View style={styles.playBadge}>
                  <Ionicons name="play" size={22} color="#fff" />
                </View>
              ) : null}
            </Pressable>
            {onMovePhoto && x.kind === "image" ? (
              <Pressable accessibilityRole="button" hitSlop={8} accessibilityLabel="移到資料夾" onPress={() => onMovePhoto(x.id)} style={[styles.tbtn, { position: "absolute", right: 4, top: 4 }]}>
                <Ionicons name="folder-open-outline" size={15} color="#fff" {...NO_SCALE} />
              </Pressable>
            ) : null}
            {/* 活動日期（杜杜龍 2026-12-16）：左下角純文字 2026/12/12，和縮圖上的影片分鐘數同一個模組（ThumbDate）；下方有「可重播」或編輯工具時排在它們上面。 */}
            {scope === "edm" && !(editUi || x.courseId) ? <ThumbDate date={thumbDateOf(x)} /> : null}
            {/* 下方一疊（杜杜龍 2026-12-09 回報「可重播的標題跑掉了」）：編輯模式的移動／更換按鈕在上、「可重播」橫條固定貼在最底下（以前橫條被往上推到卡片中間）。 */}
            {editUi || x.courseId ? (
              <View style={styles.bottomStack} pointerEvents="box-none">
                {scope === "edm" && thumbDateOf(x) ? (
                  <View style={{ height: 22 }} pointerEvents="none">
                    <ThumbDate date={thumbDateOf(x)} />
                  </View>
                ) : null}
                {editUi ? (
                  <View style={styles.tools} pointerEvents="box-none">
                    {<Pressable accessibilityRole="button" hitSlop={6} accessibilityLabel="往前移" disabled={i === 0} onPress={() => move(x.id, -1)} style={[styles.tbtn, i === 0 && { opacity: 0.35 }]}>
                      <Ionicons name="chevron-back" size={16} color="#fff" {...NO_SCALE} />
                    </Pressable>}
                    {x.courseId ? (
                      <Pressable accessibilityRole="button" hitSlop={6} accessibilityLabel="更換照片" onPress={() => replace(x)} style={[styles.tbtn, { backgroundColor: "rgba(12,96,60,0.95)" }]}>
                        <Ionicons name="swap-horizontal" size={16} color="#fff" {...NO_SCALE} />
                      </Pressable>
                    ) : (
                      <Pressable accessibilityRole="button" hitSlop={6} accessibilityLabel="刪除" onPress={() => remove(x)} style={[styles.tbtn, { backgroundColor: "rgba(179,38,30,0.9)" }]}>
                        <Ionicons name="trash" size={15} color="#fff" {...NO_SCALE} />
                      </Pressable>
                    )}
                    {<Pressable accessibilityRole="button" hitSlop={6} accessibilityLabel="往後移" disabled={i === items.length - 1} onPress={() => move(x.id, 1)} style={[styles.tbtn, i === items.length - 1 && { opacity: 0.35 }]}>
                      <Ionicons name="chevron-forward" size={16} color="#fff" {...NO_SCALE} />
                    </Pressable>}
                  </View>
                ) : null}
                {x.courseId ? (
                  <View style={[styles.courseTag, { backgroundColor: c.accent }]} pointerEvents="none">
                    <Ionicons name="school" size={13} color="#fff" {...NO_SCALE} />
                    <AppText variant="caption" numberOfLines={1} style={{ color: "#fff", fontSize: 12, lineHeight: 16, fontWeight: "800", flexShrink: 1 }} {...NO_SCALE}>
                      可重播
                    </AppText>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ))}
      </View>
      {view !== null && images.length ? <EdmLightbox album={kind === "center" || kind === "series" || kind === "course" ? albumFolderId(kind, ownerKey, kind === "center" ? (scope === "edm" ? "edm" : "cover") : undefined) : undefined} uri={images[0]!.url} title={title} showInfo={(canEdit && scope === "edm") || infoOk} items={images.map((x) => lightboxItem(x, title))} index={Math.max(0, images.findIndex((x) => x.id === view))} onClose={() => setView(null)} /> : null}
      {play ? <VideoModal item={play} onClose={() => setPlay(null)} /> : null}
    </View>
  );
}

/** 影片播放視窗（網頁版；預設有聲音，因為是使用者主動點開的）。App 版先顯示預覽圖。 */
function VideoModal({ item, onClose }: { item: CoverMediaItem; onClose: () => void }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="關閉" />
        {Platform.OS === "web" ? createElement("video", { src: resolveUrl(item.url), poster: item.posterUrl ? resolveUrl(item.posterUrl) : undefined, controls: true, autoPlay: true, playsInline: true, style: { maxWidth: "100%", maxHeight: "100%", background: "#000" } }) : null}
        <Pressable accessibilityRole="button" accessibilityLabel="關閉" onPress={onClose} style={styles.close}>
          <Ionicons name="close" size={26} color="#fff" {...({ uiOnly: true } as object)} />
        </Pressable>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  bottomStack: { position: "absolute", left: 0, right: 0, bottom: 0 },
  courseTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4 },
  playBadge: { position: "absolute", right: 6, bottom: 6, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  tools: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4, paddingVertical: 3, backgroundColor: "rgba(0,0,0,0.35)" },
  tbtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  close: { position: "absolute", top: 16, right: 16, width: 50, height: 50, borderRadius: 25, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
});
