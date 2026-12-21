import { useState } from "react";
import { FILE_AUD_LABEL, iworkAppOf } from "@/api/client";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { isLockerAudio, lockerYoutubeId, resolveUrl, youtubeThumbUrl, type LockerItemPage } from "@/api/client";
import { InlineAudio } from "@/features/player/audio-bar";
import { engine } from "@/features/player/engine";
import type { Track } from "@/features/player/engine.types";
import { PlayerSlot } from "@/features/player/player-slot";
import { SyncedTranscript } from "@/features/player/synced-transcript";
import { usePlayer } from "@/features/player/use-player";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon, type IconName } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { BlurredContain } from "@/ui/stage-frame";
import { EmbedFrame } from "./embed-frame";
import { FirstPageCover } from "./first-page";
import { fileIcon, linkHost, openItemFile } from "./locker-util";
import { LEVEL_TITLE, levelIcon } from "./locker-sheets";
import { OfficePreview, isOfficeItem, officeAutoPreview, officeOff } from "./office-view";
import { PdfFirstPage, isPdfItem } from "./pdf-view";
import { SvgPreview, ZipPreview, isSvgItem, isZipItem } from "./file-view";
import { isTextItem, useItemText } from "./text-sheet";

/**
 * 檔案分享頁上半部的預覽區（杜杜龍 2026-12-17 定案）：
 * - 不論哪一種檔案，一開始高度＝螢幕的一半；頁面往上捲時跟著縮小，縮到和課程教材封面一樣高（useStageHeight）就停住固定（杜杜龍 2026-12-17）。
 * - 「開啟」鈕依檔案類型疊在預覽區下緣（靠下對齊）（播放影片／播放聲音／放大看圖／打開文件／打開連結／看全文）；可以下載的檔案，「下載」鈕同款綠色、並排在旁邊。
 * - 下載規則：照片、影片、聲音檔只有上傳者本人可以下載（別人看得到按鈕、灰色）；YouTube 影片沒有下載、也不提供 YouTube 連結；
 *   文件大家都能下載；純文字按下載＝存成 .txt 文字檔；連結一律沒有下載鈕（杜杜龍 2026-12-21）。
 * - 影片、YouTube 按播放＝交給全站播放器（和課程教材同一個，離開頁面自動縮成小視窗、小圓圖）；
 *   聲音檔按播放＝預覽區變成跟著時間走的逐字稿（右下角可放大、縮小字體），下面是播放控制列。
 */
export function ItemPreview({ data, track, onZoom, onReadText, onReadPdf }: { data: LockerItemPage; /** 可以播放的檔案才有。 */ track: Track | null; onZoom: () => void; onReadText: () => void; /** PDF、Word、PPT、Excel：在 App 裡打開閱讀。 */ onReadPdf: () => void }) {
  const { c } = useTheme();
  const s = usePlayer();
  const it = data.item;
  // Facebook／Instagram 影片（杜杜龍 2026-12-18）：按「播放影片」＝預覽區換成官方嵌入播放器，在站內直接播。
  const embed = Platform.OS === "web" ? (it.embedUrl ?? null) : null;
  const [embedOn, setEmbedOn] = useState(false);
  // 多張照片組（食譜等，杜杜龍 2026-12-21）：左右箭頭換張，右上角「第幾張／共幾張」。
  const photos = data.photos ?? [];
  const [pi, setPi] = useState(0);
  const yt = lockerYoutubeId(it);
  const audio = isLockerAudio(it);
  const text = isTextItem(it);
  const active = !!track && s.track?.key === track.key;
  const excerpt = useItemText(text ? it : null);
  const fileUrl0 = it.downloadUrl ?? it.url;
  const box = { height: "100%" as const, backgroundColor: c.surfaceMuted }; // 高度由外框決定（Screen 的 stageCollapse：一開始半個螢幕，往上捲縮到課程封面的高度）

  if (active && track) {
    return (
      <View style={box}>
        {track.mode === "audio" ? (
          <>
            <SyncedTranscript trackKey={track.key} empty="這個聲音檔還沒有逐字稿。上傳者啟用 AI 逐字稿後，這裡會跟著播放顯示文字。" />
            <InlineAudio trackKey={track.key} />
          </>
        ) : (
          <PlayerSlot trackKey={track.key} fill />
        )}
      </View>
    );
  }

  if (embed && embedOn) {
    return (
      <View style={[box, { backgroundColor: "#000" }]}>
        <EmbedFrame url={embed} title={it.name} />
      </View>
    );
  }

  const mine = !!data.isUploader;
  const pdf = it.kind === "file" && isPdfItem(it) && !!fileUrl0; // PDF 在 App 裡直接看（杜杜龍 2026-12-17）；其他文件開外部 App
  // Word／PPT／Excel：開源元件在 App 裡直接看，不經過第三方（杜杜龍 2026-12-17 撤銷微軟檢視器）
  const office = it.kind === "file" && isOfficeItem(it) && !!fileUrl0;
  const officeNo = office ? officeOff(it) : undefined; // 舊版格式看不了：按鈕灰色＋說明
  const officeAuto = office && officeAutoPreview(it); // 不大的檔才自動顯示第一個畫面
  // SVG 向量圖、zip 壓縮檔清單、AI 檔（當 PDF 看）：也在 App 裡直接看（杜杜龍 2026-12-17）
  const svg = it.kind === "file" && isSvgItem(it) && !!fileUrl0;
  const zip = it.kind === "file" && isZipItem(it) && !!fileUrl0;
  const fallbackIcon = <View style={[StyleSheet.absoluteFill, styles.center, { paddingBottom: 76 }]}><Icon name={fileIcon(it)} size={72} color={c.accent} /></View>;
  // 檔案總管的素材：看得到的人都可以下載（杜杜龍 2026-12-19）；LINE 雲頻道維持只有上傳者本人。
  const lib = data.library;
  const ownerOnly = mine || lib ? undefined : "只有上傳者本人可以下載";
  // Keynote／Pages／Numbers：不能線上看，只顯示第一頁封面，按鈕說明要下載後用原本的 App 開。
  const iwork = iworkAppOf(it.name);
  const fileUrl = it.downloadUrl ?? it.url;
  const dl = (off?: string): Pill => ({ icon: "download-outline", label: "下載", off: off ?? (fileUrl ? undefined : "這個檔案不能下載"), onPress: () => openItemFile(it) });
  const play = (label: string): Pill => ({ icon: "play", label, onPress: () => void (track && engine.request(track)) });
  // 每一種檔案的「開啟」鈕與「下載」鈕（要改文字、圖示、誰能下載，只改這裡）。
  const pills: Pill[] = yt
    ? [play("播放影片")]
    : it.kind === "video"
      ? [play("播放影片"), dl(ownerOnly)]
      : audio
        ? [play("播放聲音"), dl(ownerOnly)]
        : it.kind === "image"
          ? [{ icon: "expand-outline", label: "放大看圖", onPress: onZoom }, dl(ownerOnly)]
          : embed
            ? [{ icon: "play", label: "播放影片", onPress: () => setEmbedOn(true) }, { icon: "open-outline", label: "打開連結", onPress: () => openItemFile(it) }]
          : it.kind === "link"
            ? [{ icon: "open-outline", label: "打開連結", onPress: () => openItemFile(it) }] /* 連結一律不提供下載鈕（杜杜龍 2026-12-21） */
            : text
              ? [{ icon: "reader-outline", label: "看全文", onPress: onReadText }, dl()]
              : [{ icon: "open-outline", label: svg ? "放大看圖" : zip ? "看完整清單" : "打開文件", off: iwork ? `請按「下載」後用 ${iwork} 開啟` : officeNo, onPress: () => (pdf || office || svg || zip ? onReadPdf() : openItemFile(it)) }, dl()];
  // 還沒有封面的多頁文件（杜杜龍 2026-12-19）：按「打開文件」之前只讀第一頁（檔案裡附的預覽圖、PDF 第一頁），不整份下載；看的人能管理就順手存成封面。
  // 清楚優先（杜杜龍 2026-12-19）：PDF 和不大的 Word／PPT／Excel 一律照原本排版畫第一頁（不用檔案附的小預覽圖，放大會糊）。
  // 雲端已畫好真正的第一頁封面（coverReady，杜杜龍 2026-12-19）：直接顯示這張圖，不再現場讀檔重畫（又慢、排版也可能跑掉）。
  const realFirst = !it.coverReady && (pdf || officeAuto);
  const firstPage = !realFirst && it.kind === "file" && !it.thumbUrl && !!fileUrl0 && (office || !!iwork || /\.(odp|odt|ods|ppsx)$/i.test(it.name));
  // .tif 瀏覽器畫不出來，改用做好的封面。
  const picture = yt ? youtubeThumbUrl(yt) : photos.length > 1 ? resolveUrl(photos[pi % photos.length]!.url) : it.kind === "image" ? resolveUrl(/\.tiff?$/i.test(it.name) && it.thumbUrl ? it.thumbUrl : it.url) : it.thumbUrl ? resolveUrl(it.thumbUrl) : null;
  return (
    <View style={[box, styles.center]}>
      {realFirst ? (
        pdf ? (
          <PdfFirstPage url={resolveUrl(fileUrl0)} fallback={fallbackIcon} />
        ) : (
          <>
            {fallbackIcon}
            <OfficePreview url={resolveUrl(fileUrl0)} name={it.name} />
          </>
        )
      ) : picture ? (
        <>
          <BlurredContain uri={picture} label={it.name} />
          {/* 雲端畫好的第一頁封面不加暗色（杜杜龍 2026-12-19：白底簡報被蓋成灰色，看起來跟原本不一樣）。 */}
          {it.coverReady ? null : <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.18)" }]} />}
          {photos.length > 1 ? (
            <>
              {([-1, 1] as const).map((d) => (
                <Pressable key={d} accessibilityRole="button" accessibilityLabel={d < 0 ? "上一張" : "下一張"} onPress={() => setPi((x) => (x + d + photos.length) % photos.length)} style={[styles.photoNav, d < 0 ? { left: 8 } : { right: 8 }]}>
                  <Icon name={d < 0 ? "chevron-back" : "chevron-forward"} size={28} color="#fff" />
                </Pressable>
              ))}
              <View pointerEvents="none" style={styles.photoNo}>
                <AppText variant="caption" style={{ color: "#fff", fontWeight: "700" }}>{`${(pi % photos.length) + 1} / ${photos.length}`}</AppText>
              </View>
            </>
          ) : null}
        </>
      ) : text ? (
        <View style={[StyleSheet.absoluteFill, { padding: space.lg, backgroundColor: c.surface }]}>
          <AppText tone="muted" style={{ lineHeight: 26, opacity: 0.75 }} numberOfLines={12}>{excerpt.text ?? excerpt.error ?? ""}</AppText>
        </View>
      ) : firstPage ? (
        <FirstPageCover
          id={it.id}
          url={resolveUrl(fileUrl0)}
          name={it.name}
          mime={it.mime}
          bytes={it.bytes}
          text={!officeAuto && !pdf}
          save={!!(data.can.edit || mine)}
          fallback={
            pdf ? (
              <PdfFirstPage url={resolveUrl(fileUrl0)} fallback={fallbackIcon} />
            ) : officeAuto ? (
              <>
                {fallbackIcon}
                <OfficePreview url={resolveUrl(fileUrl0)} name={it.name} />
              </>
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.center, { gap: space.sm, paddingBottom: 76, paddingHorizontal: space.lg }]}>
                <Icon name={fileIcon(it)} size={72} color={c.accent} />
                {office ? <AppText tone="muted" style={{ textAlign: "center" }}>{officeNo ?? "檔案比較大，按「打開文件」才開始讀取"}</AppText> : null}
              </View>
            )
          }
        />
      ) : pdf ? (
        <PdfFirstPage url={resolveUrl(fileUrl0)} fallback={<View style={[StyleSheet.absoluteFill, styles.center, { paddingBottom: 76 }]}><Icon name={fileIcon(it)} size={72} color={c.accent} /></View>} />
      ) : svg ? (
        <SvgPreview url={resolveUrl(fileUrl0)} fallback={fallbackIcon} />
      ) : zip ? (
        <ZipPreview url={resolveUrl(fileUrl0)} fallback={fallbackIcon} />
      ) : officeAuto ? (
        <>
          <View style={[StyleSheet.absoluteFill, styles.center, { paddingBottom: 76 }]}><Icon name={fileIcon(it)} size={72} color={c.accent} /></View>
          <OfficePreview url={resolveUrl(fileUrl0)} name={it.name} />
        </>
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.center, { gap: space.sm, paddingBottom: 76, paddingHorizontal: space.lg }]}>
          <Icon name={audio ? "musical-notes-outline" : fileIcon(it)} size={72} color={c.accent} />
          {it.kind === "link" ? <AppText tone="muted" numberOfLines={1}>{linkHost(it.url)}</AppText> : null}
          {office ? <AppText tone="muted" style={{ textAlign: "center" }}>{officeNo ?? "檔案比較大，按「打開文件」才開始讀取"}</AppText> : null}
        </View>
      )}
      {/* 左上角「誰看得到」：和儲存櫃縮圖同一個圖示，旁邊加中文說明（杜杜龍 2026-12-17）；和縮圖一樣只給能管理這個檔案的人看。 */}
      {data.can.edit || mine ? (
        <View pointerEvents="none" style={styles.level}>
          <Icon name={lib ? (FILE_AUD_LABEL[lib.aud].icon as IconName) : levelIcon(it.level)} size={20} color="#fff" />
          <AppText numberOfLines={1} style={{ color: "#fff", fontWeight: "700", fontSize: 15, flexShrink: 1 }}>{lib ? FILE_AUD_LABEL[lib.aud].title : LEVEL_TITLE(it.level)}</AppText>
        </View>
      ) : null}
      <View style={styles.pills}>
        {pills.map((p) => (
          <Pressable key={p.label} accessibilityRole="button" accessibilityLabel={p.label} accessibilityState={{ disabled: !!p.off }} onPress={() => (p.off ? flashText(p.off) : p.onPress())} style={[styles.pill, { backgroundColor: p.off ? c.textMuted : c.accent, opacity: p.off ? 0.75 : 1 }]}>
            <Icon name={p.icon} size={20} color={c.textOnAccent} />
            <AppText numberOfLines={1} style={{ color: c.textOnAccent, fontWeight: "800", fontSize: 17 }}>{p.label}</AppText>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** 預覽區佔螢幕高度的比例（杜杜龍 2026-12-17：一律佔螢幕一半）。 */
export const PREVIEW_RATIO = 0.5;
type Pill = { icon: IconName; label: string; /** 有值＝灰色，點了跳出這句原因。 */ off?: string; onPress: () => void };

const styles = StyleSheet.create({
  photoNav: { position: "absolute", top: "40%", width: 48, height: 48, borderRadius: 24, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  photoNo: { position: "absolute", top: 10, right: 10, paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: "rgba(0,0,0,0.5)" },
  center: { alignItems: "center", justifyContent: "center" },
  level: { position: "absolute", top: space.sm, left: space.sm, maxWidth: "80%", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 17, backgroundColor: "rgba(0,0,0,0.6)" },
  pills: { position: "absolute", left: 0, right: 0, bottom: space.md, justifyContent: "center", flexDirection: "row", gap: space.sm, paddingHorizontal: space.md, maxWidth: "100%" },
  pill: { minHeight: 52, borderRadius: 26, paddingHorizontal: 22, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, flexShrink: 1, shadowColor: "#000", shadowOpacity: 0.25, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
});
