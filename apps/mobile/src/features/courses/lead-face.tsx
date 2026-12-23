import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { type Attachment, type Lesson } from "@/api/client";
import { PersonAvatar } from "@/features/sharers/person-avatar";
import { BrandIcon } from "@/ui/brand-icon";
import { TYPE_INFO } from "@/features/link-types";
import { LeadCaption } from "@/ui/lead-caption";
import { LeadWithMarks, type ThumbMarkKind } from "@/ui/thumb-corner-mark";
import { iconSizeFor } from "@/lib/icon-px";
import { useTheme } from "@/theme/theme";
import { UI_SCALE } from "@/theme/ui-scale";

/**
 * 【一鍵復原開關】播放清單左側用分享者大頭照取代播放三角形（杜杜龍 2026-12-09 試做）。
 * 不喜歡：把 true 改成 false 再部署，全站立刻恢復成播放三角形（右下角徽章、綠色鎖頭不受影響）。
 */
export const SHARER_FACE_LEAD = true;

/** 大頭照圓形的直徑（杜杜龍 2026-12-09：再放大，比播放三角形大一些）。 */
const FACE = 40;
/**
 * 教材列左側的大頭照／播放三角形直徑（杜杜龍 2026-12-10：再放大、盡量貼近左右，但不改欄寬）：
 * 左側欄寬仍是 42（×介面倍數），圖示比欄寬大的部分平均伸進左邊留白（8）和文字前的間距（12），各伸 6。
 */
export const LEAD_FACE = Math.round(42 * UI_SCALE) + 12;

/**
 * 播放清單左側的主圖示（尚未播放時；播放中／暫停／讀取中仍由 `NowPlayingIcon` 負責，不經過這裡）：
 * 分享者有大頭照（`lesson.sharerFace`）就顯示圓形大頭照；沒有就是原本的播放三角形（音檔＝音符）。
 * 鎖住不再換成鎖頭圖示（杜杜龍 2026-12-09：改用右下角綠色鎖頭徽章，見 `LeadMarks` 的 locked）。
 */
export function LeadIcon({ lesson, color, size = 28, faceSize = FACE, matchFace }: { lesson: Pick<Lesson, "sharerFace" | "sharerFaceUrls" | "kind" | "sharer">; color: string; size?: number; /** 大頭照直徑（至尊模式用較大的 44）。 */ faceSize?: number; /** 播放三角形畫成「跟大頭照一模一樣大的圓」（右下角徽章位置才會一致）。 */ matchFace?: boolean }) {
  const face = SHARER_FACE_LEAD ? lesson.sharerFace : undefined;
  // 大頭照＝課程頁「人物」同一個模組 PersonAvatar（杜杜龍 2026-12-09）：這個人有多張人物照就自動輪播（一秒一張、隨機順序）。
  if (face) return <PersonAvatar url={face} urls={lesson.sharerFaceUrls} size={faceSize} name={lesson.sharer || "分享者"} />;
  // 沒有頭像的播放圓圈（杜杜龍 2026-12-12）：圖示字型的圓只佔外框 416/512，所以放大字型、外框固定成大頭照大小，
  // 看到的圓＝大頭照的圓，右下角徽章與底下分鐘數的位置就跟有頭像的一模一樣。
  if (matchFace)
    return (
      <View style={{ width: faceSize, height: faceSize, alignItems: "center", justifyContent: "center" }}>
        <Ionicons name={lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={Math.round(iconSizeFor((faceSize * 512) / 416))} color={color} />
      </View>
    );
  return <Ionicons name={lesson.kind === "audio" ? "musical-notes-outline" : "play-circle-outline"} size={size} color={color} />;
}

/**
 * 【全站教材列左側圖示：唯一模組】（杜杜龍 2026-12-09「教材清單要套同一個模組，不要一個個查」）
 * 課程頁章節列與其他教材（`ChapterList`／`MaterialRow`）、中心頁與系列頁「重播／附件」（`CenterMaterialsCard`）、系列上拉選單…凡是列出教材的地方一律用它：
 * - 主圖示：真正的連結／檔案類型（PDF、Google 文件、Facebook…）＝官方 Logo；其他（含 YouTube、乾淨世界、Mux 影片、音檔）＝分享者大頭照，沒有大頭照才是播放三角形。
 *   （YouTube 影片教材後端會帶 iconType "youtube"，它的 Logo 只是實心播放圓圈，所以當成一般影片：有大頭照就顯示大頭照。）
 * - 右下角小徽章（箱子、學士帽、電源、看完綠勾勾、鎖住綠色鎖頭）：`marks`／`done`／`locked`。
 * - 底下淡色小字：影音長度（`caption`，`LeadCaption`）。
 * 播放中／暫停／讀取中不經過這裡（呼叫端改放 `NowPlayingIcon`）。要改長相只改這裡。
 */
export function LessonLead({ lesson, marks = [], done, locked, caption, soon, logoSize = 30, faceSize = LEAD_FACE }: { lesson: Pick<Lesson, "sharerFace" | "sharerFaceUrls" | "kind" | "sharer"> & { iconType?: Attachment["type"] }; marks?: ThumbMarkKind[]; done?: boolean; locked?: boolean; caption?: string; /** 準備中：沙漏、不加徽章。 */ soon?: boolean; logoSize?: number; /** 大頭照與播放三角形的直徑（兩者一樣大，杜杜龍 2026-12-10）。 */ faceSize?: number }) {
  const { c } = useTheme();
  const logo = lesson.iconType && lesson.iconType !== "youtube" && lesson.iconType !== "ganjing" ? lesson.iconType : undefined;
  const main = soon ? <Ionicons name="hourglass-outline" size={28} color={c.textMuted} /> : logo ? <BrandIcon type={logo} fallback={TYPE_INFO[logo].icon as never} size={logoSize} /> : <LeadIcon lesson={lesson} color={c.textMuted} faceSize={faceSize} matchFace />;
  return (
    <>
      <LeadWithMarks main={main} kinds={soon ? [] : marks} color={c.accent} done={!soon && done} locked={!soon && locked} />
      {!soon && !locked && caption ? <LeadCaption text={caption} /> : null}
    </>
  );
}
