import Ionicons from "@expo/vector-icons/Ionicons";
import { Platform, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { isCompanyHost } from "@/features/courses/unit-filter";
import { AmwayIcon } from "@/ui/brand-icons";
import { THUMB_TEXT_FX } from "@/ui/thumb-duration";
import { ThumbDone } from "@/ui/thumb-done";

/**
 * 教材的小標記種類（杜杜龍 2026-12-08）：
 * company＝安麗公司主辦（安麗 A 標誌，和課程首頁「安麗官方資源」同一個）、speaker＝主題（學士帽）、summary＝總結（電源）、
 * full＝完整版影片（實心箱子 cube，杜杜龍 2026-12-08 選箱子系列 1 號；2026-12-09 改成和學士帽一樣當小徽章，左側主圖示一律是播放三角形）、
 * shorts＝短片（底片，杜杜龍 2026-12-08 從 20 款選 2）、file＝檔案（不分 PPT／PDF／網址…，一律迴紋針）、audio＝純音檔（音符）。一堂可以同時有好幾個。
 */
export type ThumbMarkKind = "company" | "full" | "speaker" | "summary" | "shorts" | "file" | "audio";

const ION: Record<Exclude<ThumbMarkKind, "company">, { name: "cube" | "school" | "power" | "film" | "attach" | "musical-note"; label: string }> = {
  full: { name: "cube", label: "完整版影片" },
  speaker: { name: "school", label: "主題" },
  summary: { name: "power", label: "總結與銷售課程" },
  shorts: { name: "film", label: "短片" },
  file: { name: "attach", label: "檔案" },
  audio: { name: "musical-note", label: "音檔" },
};

/** 教材要顯示哪些標記（順序固定：安麗、完整版、主題、總結、短片、檔案、音檔）。course＝所屬教材卡（判斷主辦單位是不是安麗公司）。 */
export const lessonMarks = (
  l: { full?: boolean | null; fullMark?: boolean; isSpeaker?: boolean; isSummary?: boolean; isShorts?: boolean; isShort?: boolean; isFile?: boolean; isAudio?: boolean },
  course?: { hostUnit?: string | null },
): ThumbMarkKind[] => {
  const out: ThumbMarkKind[] = [];
  if (isCompanyHost(course?.hostUnit)) out.push("company");
  if (l.full || l.fullMark) out.push("full"); // fullMark＝教材勾了「完整版影片」（杜杜龍 2026-12-13）
  if (l.isSpeaker) out.push("speaker");
  if (l.isSummary) out.push("summary");
  if (l.isShorts || l.isShort) out.push("shorts");
  if (l.isFile) out.push("file");
  if (l.isAudio) out.push("audio");
  return out;
};

/** 單一個標記圖示（白色＋描邊陰影用在縮圖上；綠色用在課程頁播放清單的圖示徽章）。 */
export function MarkIcon({ kind, size, color, fx }: { kind: ThumbMarkKind; size: number; color: string; /** 縮圖上的白字特效（描邊＋陰影）。 */ fx?: boolean }) {
  if (kind === "company") {
    // SVG 沒有文字陰影：描邊直接畫在路徑上，陰影用外層的 drop-shadow（網頁）／shadow（iOS）。
    return (
      <View accessibilityLabel="安麗公司" style={fx ? (Platform.OS === "web" ? ({ filter: "drop-shadow(0 1px 2px rgba(0,0,0,1)) drop-shadow(0 0 1px rgba(0,0,0,0.9))" } as object) : { shadowColor: "#000", shadowOpacity: 1, shadowRadius: 2, shadowOffset: { width: 0, height: 1 } }) : undefined}>
        <AmwayIcon size={size} color={color} outline={fx ? "rgba(70,70,70,0.9)" : undefined} noScale />
      </View>
    );
  }
  return <Ionicons name={ION[kind].name} size={size} color={color} accessibilityLabel={ION[kind].label} style={fx ? THUMB_TEXT_FX : undefined} />;
}

/**
 * 【屬性小圖示的順序：全站唯一規則】（杜杜龍 2026-12-09 永久）
 * 屬性圖示（安麗、完整版、主題、總結、短片、檔案、音檔）照 `lessonMarks` 的順序；「已完成綠勾勾」「鎖頭」一律排第二順位
 * （第一個屬性圖示之後；沒有屬性圖示時就是第一個）。排列見 `MarkColumn`：第一個在右下角，第二個在右邊中間，往上直排。
 */
export function orderMarks<T>(attrs: T[], status: T[]): T[] {
  return attrs.length ? [attrs[0]!, ...status, ...attrs.slice(1)] : status;
}

/**
 * 【屬性小圖示的排列：全站唯一模組】（杜杜龍 2026-12-09 永久：兩個以上一律靠右上下直排，第一個在右下角、第二個在右邊中間）。
 * 由下往上排（column-reverse），放在縮圖／圖示的右下角；播放清單（`LeadMarks`）與縮圖清單（`ThumbCornerMark`）都用它，要改排列只改這裡。
 */
function MarkColumn({ items, style }: { items: React.ReactNode[]; style: object }) {
  if (!items.length) return null;
  return <View pointerEvents="none" style={[{ position: "absolute", flexDirection: "column-reverse", alignItems: "center" }, style]}>{items}</View>;
}

/**
 * 縮圖內的白色小圖示（杜杜龍 2026-12-08 起；2026-12-09 改成靠右直排）：安麗／主題／總結／短片／檔案／音檔，加上「已完成」綠勾勾（第二順位）。
 * 第一個在縮圖右下角、第二個在右邊中間、再往上；描邊與陰影和縮圖上的白字一樣（`THUMB_TEXT_FX`）。放在縮圖容器（relative、overflow hidden）裡；鎖住時也照樣顯示。
 * 清單列縮圖（`RowThumb`）、至尊模式搜尋的單元縮圖都用它。
 */
export function ThumbCornerMark({ kinds, done, size = 14 }: { kinds: ThumbMarkKind[]; /** 已看完：綠勾勾排第二順位。 */ done?: boolean; size?: number }) {
  const items = orderMarks<React.ReactNode>(
    kinds.map((k) => <MarkIcon key={k} kind={k} size={size} color="#fff" fx />),
    done ? [<ThumbDone key="done" size={Math.round(size * 1.15)} />] : [],
  );
  return <MarkColumn items={items} style={{ right: 4, bottom: 3, gap: Math.max(2, Math.round(size * 0.2)) }} />;
}
/** 縮圖右側小圖示欄佔的寬度（影片長度等文字要讓開，免得和右下角圖示重疊）。 */
export const thumbMarkWidth = (kinds: ThumbMarkKind[], done?: boolean, size = 14) => (kinds.length || done ? Math.round(size * 1.15) + 6 : 0);

/**
 * 課程頁播放清單左側圖示（播放鈕／官方 Logo／大頭照）右下角的綠色小徽章（白底圓角膠囊，杜杜龍 2026-11-19 起的學士帽徽章同一個樣子）：
 * 和縮圖同一組標記、同一個判斷（`lessonMarks`）；一堂有好幾個就由右下角往上直排（杜杜龍 2026-12-09，取代並排）。
 */
export function LeadMarks({ kinds, color, done, locked }: { kinds: ThumbMarkKind[]; color: string; /** 已看完：綠色勾勾（和列表縮圖的 `ThumbDone` 同一款，取代舊的小樹苗，杜杜龍 2026-12-09）。 */ done?: boolean; /** 鎖住：綠色鎖頭（杜杜龍 2026-12-09：全站鎖住一律用這個小徽章，不再換掉主圖示、不再蓋大遮罩）。 */ locked?: boolean }) {
  // 順序：第一個屬性圖示 → 鎖頭／已完成（第二順位）→ 其他屬性圖示；由右下角往上直排（杜杜龍 2026-12-09，orderMarks／MarkColumn）。
  const items = orderMarks<React.ReactNode>(
    kinds.map((k) => <MarkIcon key={k} kind={k} size={14} color={color} />),
    [...(locked ? [<Ionicons key="lock" name="lock-closed" size={14} color={color} accessibilityLabel="鎖住" />] : []), ...(done ? [<DoneCheck key="done" size={14} />] : [])],
  );
  return <MarkColumn items={items} style={{ right: -6, bottom: -6, gap: 2, backgroundColor: "#fff", borderRadius: 11, padding: 2 }} />;
}

/**
 * 播放清單左側圖示右下角的「已完成」綠勾勾（杜杜龍 2026-12-09：取代小樹苗）：和列表縮圖左下角的 `ThumbDone` 同一款
 * （綠色圓底、白色勾，`c.success`），只是不加縮圖白字特效、不絕對定位（放在 `LeadMarks` 的白底膠囊裡）。
 */
export function DoneCheck({ size = 14 }: { size?: number }) {
  const { c } = useTheme();
  const dot = Math.round(size * 0.5);
  return (
    <View accessibilityLabel="已完成" style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", width: dot, height: dot, borderRadius: dot / 2, backgroundColor: "#fff" }} />
      <Ionicons name="checkmark-circle" size={size} color={c.success} />
    </View>
  );
}

/** 播放清單左側：主圖示（一律播放三角形／音符／鎖頭／官方 Logo）＋右下角小徽章（安麗、完整版、主題、總結、短片、看完勾勾）。沒有徽章就只回主圖示。 */
export function LeadWithMarks({ main, kinds, color, done, locked }: { main: React.ReactElement; kinds: ThumbMarkKind[]; color: string; done?: boolean; locked?: boolean }) {
  if (!kinds.length && !done && !locked) return main;
  return (
    // 外框跟著主圖示大小（至少 40）：大頭照放大後，徽章仍貼在圓的右下角（杜杜龍 2026-12-10）。
    <View style={{ minWidth: 40, minHeight: 40, alignItems: "center", justifyContent: "center" }}>
      {main}
      <LeadMarks kinds={kinds} color={color} done={done} locked={locked} />
    </View>
  );
}
