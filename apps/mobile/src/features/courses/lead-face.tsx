import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Image, View } from "react-native";
import { resolveUrl, type Attachment, type Lesson } from "@/api/client";
import { BrandIcon } from "@/ui/brand-icon";
import { TYPE_INFO } from "@/features/link-types";
import { LeadCaption } from "@/ui/lead-caption";
import { LeadWithMarks, type ThumbMarkKind } from "@/ui/thumb-corner-mark";
import { useThumb } from "@/lib/thumb";
import { useTheme } from "@/theme/theme";

/**
 * 【一鍵復原開關】播放清單左側用分享者大頭照取代播放三角形（杜杜龍 2026-12-09 試做）。
 * 不喜歡：把 true 改成 false 再部署，全站立刻恢復成播放三角形（右下角徽章、綠色鎖頭不受影響）。
 */
export const SHARER_FACE_LEAD = true;

/** 大頭照圓形的直徑（杜杜龍 2026-12-09：再放大，比播放三角形大一些）。 */
const FACE = 40;

/**
 * 播放清單左側的主圖示（尚未播放時；播放中／暫停／讀取中仍由 `NowPlayingIcon` 負責，不經過這裡）：
 * 分享者有大頭照（`lesson.sharerFace`）就顯示圓形大頭照；沒有就是原本的播放三角形（音檔＝音符）。
 * 鎖住不再換成鎖頭圖示（杜杜龍 2026-12-09：改用右下角綠色鎖頭徽章，見 `LeadMarks` 的 locked）。
 */
export function LeadIcon({ lesson, color, size = 28 }: { lesson: Pick<Lesson, "sharerFace" | "kind">; color: string; size?: number }) {
  const thumb = useThumb();
  const { c } = useTheme();
  const [failed, setFailed] = useState(false);
  const face = SHARER_FACE_LEAD && !failed ? lesson.sharerFace : undefined;
  if (face) {
    return (
      <View style={{ width: FACE, height: FACE, borderRadius: FACE / 2, overflow: "hidden", backgroundColor: c.accentSoft }}>
        <Image source={{ uri: thumb(resolveUrl(face), FACE * 2) }} style={{ width: FACE, height: FACE }} resizeMode="cover" onError={() => setFailed(true)} accessibilityIgnoresInvertColors />
      </View>
    );
  }
  return <Ionicons name={lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={size} color={color} />;
}

/**
 * 【全站教材列左側圖示：唯一模組】（杜杜龍 2026-12-09「教材清單要套同一個模組，不要一個個查」）
 * 課程頁章節列與其他教材（`ChapterList`／`MaterialRow`）、中心頁與系列頁「重播／檔案」（`CenterMaterialsCard`）、系列上拉選單…凡是列出教材的地方一律用它：
 * - 主圖示：真正的連結／檔案類型（PDF、Google 文件、Facebook…）＝官方 Logo；其他（含 YouTube、Mux 影片、音檔）＝分享者大頭照，沒有大頭照才是播放三角形。
 *   （YouTube 影片教材後端會帶 iconType "youtube"，它的 Logo 只是實心播放圓圈，所以當成一般影片：有大頭照就顯示大頭照。）
 * - 右下角小徽章（箱子、學士帽、電源、看完綠勾勾、鎖住綠色鎖頭）：`marks`／`done`／`locked`。
 * - 底下淡色小字：影音長度（`caption`，`LeadCaption`）。
 * 播放中／暫停／讀取中不經過這裡（呼叫端改放 `NowPlayingIcon`）。要改長相只改這裡。
 */
export function LessonLead({ lesson, marks = [], done, locked, caption, soon, logoSize = 30 }: { lesson: Pick<Lesson, "sharerFace" | "kind"> & { iconType?: Attachment["type"] }; marks?: ThumbMarkKind[]; done?: boolean; locked?: boolean; caption?: string; /** 準備中：沙漏、不加徽章。 */ soon?: boolean; logoSize?: number }) {
  const { c } = useTheme();
  const logo = lesson.iconType && lesson.iconType !== "youtube" ? lesson.iconType : undefined;
  const main = soon ? <Ionicons name="hourglass-outline" size={28} color={c.textMuted} /> : logo ? <BrandIcon type={logo} fallback={TYPE_INFO[logo].icon as never} size={logoSize} /> : <LeadIcon lesson={lesson} color={c.textMuted} />;
  return (
    <>
      <LeadWithMarks main={main} kinds={soon ? [] : marks} color={c.accent} done={!soon && done} locked={!soon && locked} />
      {!soon && !locked && caption ? <LeadCaption text={caption} /> : null}
    </>
  );
}
