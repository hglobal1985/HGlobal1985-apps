import { albumFolderId } from "@/lib/album-open";
import { ThumbDate, thumbDateOf } from "@/ui/thumb-duration";
import { router } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { createElement, useEffect, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { api, resolveUrl, type CoverMediaItem, type CoverMediaKind, type CoverScope } from "@/api/client";
import { confirmAsk, confirmDanger } from "@/features/confirm";
import { downloadImages, shareImages } from "@/lib/share";
import { useSelectMode } from "@/lib/select-mode";
import { SelectMark, SelectToolbar, type SelectAction } from "@/ui/select-toolbar";
import { albumDeleteOff, albumReplaceOff, albumShareOff } from "./album-select";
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
const WEB = Platform.OS === "web";
/** 長按多選的格子：網頁版不要跳出選字、iPhone 的圖片預覽選單（和雲頻道格子同一個做法）。 */
const NO_SELECT = WEB ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as object) : null;
const LONG_PRESS_MS = 350;

/**
 * 相簿（杜杜龍 2026-11-21）：中心頁第一個分頁「相簿」，也用在系列、課程封面的照片管理。
 * 與封面輪播是同一份資料（cover_media）：這裡新增的照片與短片，會直接出現在封面輪播；管理者可上傳、整理順序、刪除。
 * 點照片開全螢幕看圖（可左右翻整本相簿）；點影片開播放視窗。
 *
 * 長按多選（杜杜龍 2026-12-20，`canSelect`；目前用在中心頁 EDM 分頁）：有管理權限的人長按一張＝進入全站共用的多選工具列
 * （`ui/select-toolbar.tsx` 的 `SelectToolbar`＋`lib/select-mode.ts` 的 `useSelectMode`），可以分享、下載、更換照片、刪除。
 * 已經綁定課程的 EDM 不能刪：刪除鈕保持顯示、灰色，原因用小字寫在工具列下方（規則在 `album-select.ts`）。
 * 相簿照片沒有搬移／剪下貼上的後端功能，所以工具列沒有這三顆（綁定課程的 EDM 更是一律不提供）。
 */
export function CoverAlbum({ kind, ownerKey, title, items, canEdit, onChanged, scope, emptyHint, onMovePhoto, blocked, canSelect = false }: { /** 可以長按進入多選編輯工具列（有管理權限的人才給 true；不必先按上方「編輯」）。 */ canSelect?: boolean; /** 不能放大看／播放的原因（非寰宇限制，杜杜龍 2026-12-16）：有值時點照片只跳一句話說明，不開大圖。 */ blocked?: string | null; /** 區塊相簿：有資料夾管理權限的人，每張照片右上角多一顆「移到資料夾」鈕（杜杜龍 2026-11-26）。 */ onMovePhoto?: (id: string) => void; kind: CoverMediaKind; ownerKey: string; title: string; items: CoverMediaItem[]; canEdit: boolean; onChanged: () => void; /** 中心的儲存區（cover＝封面編輯、edm＝EDM 分頁）；系列、課程不用給。 */ scope?: CoverScope; emptyHint?: string }) {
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
  // 長按多選（杜杜龍 2026-12-20）：全站共用的選取狀態與工具列；至尊模式不提供管理編輯（adminEdit＝false）。
  const selectOk = canSelect && adminEdit;
  const pick = useSelectMode({ backPriority: 6 });
  const exitPick = pick.exit;
  const keepPick = pick.keep;
  const [busy, setBusy] = useState(false);
  useEffect(() => exitPick(), [kind, ownerKey, scope, selectOk, exitPick]);
  // 清單重新讀取後，已經不在的照片從勾選裡拿掉。
  useEffect(() => {
    const ids = new Set(items.map((x) => x.id));
    keepPick((id) => ids.has(id));
  }, [items, keepPick]);
  const picking = selectOk && pick.on;
  const picked = picking ? items.filter((x) => pick.has(x.id)) : [];
  const n = picked.length;
  const noun = scope === "edm" ? "EDM" : "照片";
  const ids = items.map((x) => x.id);
  const sharePicked = async () => {
    const r = await shareImages(title, picked.map((x) => x.url));
    if (r === "copied") flashText("已複製連結");
  };
  const downloadPicked = async () => {
    try {
      await downloadImages(picked.map((x) => x.url), title);
    } catch {
      flashText("下載失敗，請再試一次");
    }
  };
  const removePicked = async () => {
    const list = picked;
    if (busy || !list.length || albumDeleteOff(list)) return;
    if (list.length === 1) {
      // danger-ok: 杜杜龍 2026-12-20 指定「刪單張照片不用輸入 ok」，一般確認即可
      if (!(await confirmAsk(`刪除這張${noun}？`, "刪除後無法復原。", "刪除"))) return;
    } else if (!(await confirmDanger(`刪除 ${list.length} 張${noun}`, `確定一次刪除這 ${list.length} 張？刪除後無法復原。`, "刪除"))) return;
    setBusy(true);
    let ok = 0;
    let err = "";
    for (const x of list) {
      try {
        await api("DELETE", `/admin/cover-media/${encodeURIComponent(x.id)}`);
        ok++;
      } catch (e) {
        err ||= (e as Error).message;
      }
    }
    setBusy(false);
    flashText(err ? (ok ? `已刪除 ${ok} 張；其餘沒有刪除：${err}` : err) : `已刪除 ${ok} 張`);
    if (ok) exitPick();
    onChanged();
  };
  // 工具列按鈕（順序＝畫面上由左到右）。沒有搬移／剪下／貼上：相簿照片沒有這些後端功能，綁定課程的 EDM 也一律不提供。
  const acts: SelectAction[] = picking
    ? [
        { key: "share", label: "分享", icon: "share", off: albumShareOff(picked, "分享"), onPress: () => void sharePicked() },
        { key: "download", label: "下載", icon: "download-outline", off: albumShareOff(picked, "下載"), onPress: () => void downloadPicked() },
        { key: "replace", label: "更換照片", icon: "swap-horizontal", off: albumReplaceOff(picked), onPress: () => (replace(picked[0]!), exitPick()) },
        { key: "delete", label: "刪除", icon: "trash-outline", danger: true, off: albumDeleteOff(picked), showOff: true, onPress: () => void removePicked() },
      ]
    : [];
  return (
    <View style={{ gap: space.md }} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {!items.length ? <EmptyState icon="images-outline" title={scope === "edm" ? "還沒有 EDM" : "還沒有照片"} body={editUi ? emptyHint ?? (scope === "edm" ? "按右下角「新增教材 › 上傳EDM」新增。" : undefined) : undefined} /> : null}
      {picking ? (
        <View style={[styles.pickBar, { backgroundColor: c.background }]}>
          <SelectToolbar count={n} allOn={pick.allOn(ids)} canAll={ids.length > 0} busy={busy} acts={acts} onAll={() => pick.all(ids)} onCancel={exitPick} noun={noun} unit="張" />
        </View>
      ) : null}
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
        {items.map((x, i) => (
          // 已連結教材卡的 EDM 更醒目（杜杜龍 2026-12-09）：整張加粗綠框，下方一條實心綠色「學士帽＋可重播」橫條；點了直接開該課程卡。
          <View key={x.id} style={{ width: tile || "33%", height: tile ? (scope === "edm" ? Math.round((tile * 4) / 3) : tile) : 100, borderRadius: radius.sm, overflow: "hidden", backgroundColor: c.surfaceMuted, ...(x.courseId ? { borderWidth: 3, borderColor: c.accent } : {}) }}>
            <Pressable accessibilityRole="button" accessibilityState={picking ? { selected: pick.has(x.id) } : undefined} accessibilityLabel={picking ? (pick.has(x.id) ? "已選取，點一下取消" : "點一下選取") : `${x.courseId && !editUi ? `開啟課程：${x.courseTitle || ""}` : x.kind === "video" ? "播放影片" : "放大照片"}${selectOk ? "，長按可以選取" : ""}`} onLongPress={selectOk ? () => pick.start(x.id) : undefined} delayLongPress={LONG_PRESS_MS} onPress={() => (picking ? pick.toggle(x.id) : x.courseId && !editUi ? router.push(`/course/${x.courseId}` as never) : blocked && !editUi ? flashText(blocked) : x.kind === "video" ? setPlay(x) : setView(x.id))} /* 綁定教材卡的 EDM：點了直接開那張課程卡，不放大（杜杜龍 2026-12-09）；編輯狀態仍可放大看 */ style={[StyleSheet.absoluteFill, selectOk ? NO_SELECT : null, picking && pick.has(x.id) ? { opacity: 0.55 } : null]}>
              {x.kind === "image" || x.posterUrl ? <Image source={{ uri: thumb(resolveUrl(x.kind === "video" ? x.posterUrl! : x.url), 480) }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: "#222" }]} />}
              {x.kind === "video" ? (
                <View style={styles.playBadge}>
                  <Ionicons name="play" size={22} color="#fff" />
                </View>
              ) : null}
            </Pressable>
            {/* 多選中：每格右上角一個勾選圈（右下角是「可重播」橫條與影片播放鈕，所以放右上）。 */}
            {picking ? <SelectMark on={pick.has(x.id)} corner="top" /> : null}
            {onMovePhoto && x.kind === "image" && !picking ? (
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
                {editUi && !picking ? (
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
  // 多選工具列：往下滑時釘在頂端（網頁 position: sticky；和雲頻道同一個做法），才不會選到下面的照片時看不到工具列。
  pickBar: { paddingVertical: 4, ...(WEB ? ({ position: "sticky", top: 0, zIndex: 6 } as object) : null) },
  bottomStack: { position: "absolute", left: 0, right: 0, bottom: 0 },
  courseTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4 },
  playBadge: { position: "absolute", right: 6, bottom: 6, width: 34, height: 34, borderRadius: 17, backgroundColor: "rgba(0,0,0,0.55)", alignItems: "center", justifyContent: "center" },
  tools: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4, paddingVertical: 3, backgroundColor: "rgba(0,0,0,0.35)" },
  tbtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: "rgba(0,0,0,0.6)", alignItems: "center", justifyContent: "center" },
  backdrop: { flex: 1, backgroundColor: "#000", alignItems: "center", justifyContent: "center" },
  close: { position: "absolute", top: 16, right: 16, width: 50, height: 50, borderRadius: 25, backgroundColor: "rgba(0,0,0,0.5)", alignItems: "center", justifyContent: "center" },
});
