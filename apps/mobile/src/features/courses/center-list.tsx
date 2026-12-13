import { useMemo, type ReactNode } from "react";
import { useAutoFold } from "./auto-fold";
import { VIEW_TAB_LABEL } from "./download-tab";
import { router } from "expo-router";
import { courseInvitePath } from "@/lib/course-path";
import { StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { resolveUrl, shareSeries, type CourseSummary } from "@/api/client";
import { eventDays } from "@/features/format";
import { courseShareParts, shareLink } from "@/lib/share";
import { useThumb } from "@/lib/thumb";
import { space } from "@/theme/tokens";
import { BrandCover, Card, LoadingLadybug, ThumbFallback } from "@/ui";
import { lessonHref } from "@/lib/lesson-href";
import { useApi } from "@/state/session";
import type { Attachment } from "@/api/client";
import { LessonMetaLine } from "./lesson-meta";
import { CompactRow, LIST_CARD, ListSection, MetaLine, RowButtons } from "./compact-row";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { RowShare } from "./lesson-list";
import { SectionActions } from "./material-rows";
import { LessonLead } from "./lead-face";
import { minutesText } from "@/features/format";

/**
 * 全站「列表」格式唯一來源（杜杜龍 2026-11-21；分頁 2026-12-08 改名「列表」）：中心頁「列表」分頁、系列頁「列表」都用它（格式比照教材清單）：一張卡，一列一張 EDM 卡片，兩行緊密排列——
 * 第一行課程標題、第二行「日期 主講人 獎銜」；左側封面縮圖（左右留邊）、右側分享鈕；點一列進該卡片。
 * （杜杜龍 2026-11-21：卡片上方的「中心名稱＋教材數量」標題已刪除，所以 title 參數不再顯示。）
 */
export function CenterListCard({ courses, trailing, titleOf }: { title?: string; courses: CourseSummary[]; /** 有給就取代右側分享鈕（系列頁編輯模式放排序／隱藏鈕）。 */ trailing?: (course: CourseSummary, index: number) => ReactNode; /** 列上顯示的名稱（系列頁拿掉和系列名稱重複的字，杜杜龍 2026-12-13）；沒給＝課程名稱。 */ titleOf?: (course: CourseSummary) => string }) {
  return (
    <Card style={LIST_CARD}>
      {courses.map((course, i) => (
        <CenterListRow key={course.id} course={course} trailing={trailing?.(course, i)} shown={titleOf?.(course)} />
      ))}
    </Card>
  );
}

function CenterListRow({ course, trailing, shown }: { course: CourseSummary; trailing?: ReactNode; shown?: string }) {
  const thumb = useThumb();
  const img = course.coverUrl || course.edmUrl;
  const date = course.eventStart && !course.isList ? eventDays(course.eventStart, course.eventEnd) : undefined;
  const who = [course.speaker, course.speakerRankName].filter(Boolean).join(" ");
  const share = () => shareLink(course.title, courseInvitePath(course), courseShareParts(course));
  return (
    <CompactRow
      faded={course.materialCount === 0}
      label={course.title}
      onPress={() => router.push(`/course/${course.id}`)}
      leading={
        <View style={styles.thumb}>
          {course.brand ? <BrandCover brand={course.brand} fill /> : img ? <Image source={{ uri: thumb(resolveUrl(img), 160) }} style={{ width: "100%", height: "100%" }} resizeMode="cover" accessibilityIgnoresInvertColors /> : <ThumbFallback />}
        </View>
      }
      title={shown || course.title}
      meta={<MetaLine date={date} text={who} />}
      actions={
        trailing ?? (
          <RowButtons>
            <RowAddToList target={{ kind: "course", ref: course.id }} title={course.title} />
            <RowShare label={`分享：${course.title}`} onShare={share} />
          </RowButtons>
        )
      }
    />
  );
}

const styles = StyleSheet.create({
  thumb: { width: 56, height: 36, borderRadius: 6, overflow: "hidden", backgroundColor: "#fff" },
});

/** 中心頁「列表」「附件」分頁裡的一筆教材（後端 GET /center-materials）。 */
type CenterMaterial = { /** 安麗行動大學的連結（杜杜龍 2026-12-11「安麗行動大學」分類）。 */ amway?: boolean; id: string; courseId: string; courseTitle: string; /** 所屬系列（分享文字用）。 */ series?: string; /** 所屬區塊名稱與編號（沒有區塊＝null）。 */ block: string | null; blockId: string | null; /** 區塊永久編號（分享網址 ?b=數字）。 */ blockNo?: number; title: string; kind: string; /** 有影音來源：點了直接播放。 */ playable?: boolean; sharer: string; sharerRankName: string; sharerTitle?: string; extraSharers?: { name: string; rankName: string; title: string }[]; showLessonDates?: boolean; eventDate: string | null; iconType?: Attachment["type"]; /** 分享者大頭照（有的話當播放圖示，杜杜龍 2026-12-09）。 */ sharerFace?: string; sharerFaceUrls?: string[]; /** 影音長度（分鐘）。 */ minutes?: number; /** 勾了「開新視窗下載」的檔案／連結教材：同步列在「附件」分頁（杜杜龍 2026-12-08；2026-12-10 起「列表」也照樣顯示）。 */ download?: boolean; /** 這個教材帶了幾個附件（杜杜龍 2026-12-10）。 */ extras?: number };

/** 這批卡片裡的所有教材（同一批只向伺服器要一次，「列表」「附件」兩個分頁共用）。 */
function useCenterMaterials(courseIds: string[]) {
  const key = courseIds.join(",");
  return useApi<{ items: CenterMaterial[] }>(key ? `/center-materials?ids=${encodeURIComponent(key)}` : null);
}

/**
 * 這批卡片有沒有「附件」（決定要不要顯示「附件」分類標籤；沒有內容就不顯示，杜杜龍 2026-12-08；2026-12-10「檔案」改名「附件」）。
 * cards＝畫面手上的課程清單（`/courses` 每張卡帶 `hasFiles`）：教材清單還沒讀回來之前先用它決定，「附件」分頁和其他分頁同時出現、不會晚一秒才擠進來
 * （杜杜龍 2026-12-09）；教材清單讀回來後以它為準。
 */
/** 列在「附件」分頁的教材：勾了「開新視窗下載」的檔案／連結，或帶了附件的教材（杜杜龍 2026-12-10）。 */
const isFileEntry = (m: CenterMaterial) => !!m.download || !!m.extras;

export function useHasFiles(courseIds: string[], cards?: readonly { id: string; hasFiles?: boolean }[]): boolean {
  const data = useCenterMaterials(courseIds).data;
  const known = useMemo(() => {
    if (!cards?.length || !courseIds.length) return false;
    const ids = new Set(courseIds);
    return cards.some((x) => x.hasFiles && ids.has(x.id));
  }, [cards, courseIds]);
  return data ? data.items.some(isFileEntry) : known;
}

/** 這批卡片裡有沒有「安麗行動大學」的連結（杜杜龍 2026-12-11：有才顯示「安麗行動大學」分類標籤）。 */
export function useHasAmway(courseIds: string[]): boolean {
  const data = useCenterMaterials(courseIds).data;
  return !!data?.items.some((m) => m.amway);
}

/** 中心頁分類標籤加上「安麗行動大學」（杜杜龍 2026-12-11）：排在「附件」後面，沒有「附件」就排在「列表」後面；沒有「列表」（例如寰宇總部）就不加。 */
export function withAmwayTab<K extends string>(opts: { key: K; label: string }[], show: boolean): { key: K | "amway"; label: string }[] {
  const at = Math.max(opts.findIndex((x) => x.key === "files"), opts.findIndex((x) => x.key === "list"));
  if (!show || at < 0) return opts;
  return [...opts.slice(0, at + 1), { key: "amway" as const, label: VIEW_TAB_LABEL.amway }, ...opts.slice(at + 1)];
}

/**
 * 中心頁、系列頁的「列表」與「附件」分頁【共用模組】（杜杜龍 2026-11-21 更正；2026-12-08 加「檔案」；2026-12-10 改名「附件」）：
 * 列出這批卡片裡的「每一個教材」（章節與其他教材，不只是課程本身），列的樣子用全站清單列模組（`CompactRow`）：
 * 類型圖示、第一行教材名稱、第二行「日期 分享者 獎銜」。每組上方是「區塊名稱（沒有區塊就用卡片名稱）＋數量」。
 * - only="list"（預設）：教材但不含附件教材（附件只在「附件」分頁，杜杜龍 2026-12-12）；點一列進該課程（章節直接開始播放）。
 * - only="files"：只列勾了「開新視窗下載」的檔案／連結，以及帶了附件的教材；點一列進該卡片並標出那一列（和列表點檔案同一套 share-mark）。
 */
export function CenterMaterialsCard({ courseIds, only = "list" }: { courseIds: string[]; /** amway＝只列安麗行動大學的連結（杜杜龍 2026-12-11）。 */ only?: "list" | "files" | "amway" }) {
  const { data, loading } = useCenterMaterials(courseIds);
  const fold = useAutoFold(undefined, undefined, `center:${[...courseIds].sort().join(",")}`); // 「列表」「附件」同一組展開狀態同步（杜杜龍 2026-12-11）；綠色標題列：一頁放得下全部展開、放不下全部收起（杜杜龍 2026-12-09，見 auto-fold.ts）
  if (loading && !data) return <LoadingLadybug />;
  const amway = only === "amway";
  const files = only === "files" || amway; // 安麗行動大學分頁的排法與點按方式和「附件」相同
  const items = (data?.items ?? []).filter((m) => (amway ? !!m.amway : files ? isFileEntry(m) : !m.download));
  if (!items.length) return null;
  // 依「區塊名稱（沒有區塊就用課程名稱）」分組，每組上方一條標題列＋教材數；組與組之間依該組最新的日期由新到舊。
  const groups = new Map<string, { title: string; courseId: string; blockId: string | null; items: CenterMaterial[]; latest: string }>();
  for (const m of items) {
    const k = `${m.courseId}|${m.block ?? ""}`;
    const g = groups.get(k) ?? { title: m.block || m.courseTitle, courseId: m.courseId, blockId: m.blockId, items: [], latest: "" };
    g.items.push(m);
    if ((m.eventDate ?? "") > g.latest) g.latest = m.eventDate ?? "";
    groups.set(k, g);
  }
  // 2026-12-09 杜杜龍：取消「尚未分段章節」合併區塊，改成依課程分區塊——只有一個教材的區塊併回它所屬的課程（標題＝課程名稱）；
  // 組與組之間依最新的日期由新到舊。「附件」分頁照舊每個檔案留在自己的區塊名稱底下。
  const all = [...groups.values()];
  const byCourse = new Map<string, { title: string; courseId: string; blockId: string | null; items: CenterMaterial[]; latest: string }>();
  const kept: typeof all = [];
  for (const g of all) {
    if (files || g.items.length > 1) { kept.push(g); continue; }
    const cg = byCourse.get(g.courseId) ?? { title: g.items[0]!.courseTitle, courseId: g.courseId, blockId: null, items: [], latest: "" };
    cg.items.push(...g.items);
    if (g.latest > cg.latest) cg.latest = g.latest;
    byCourse.set(g.courseId, cg);
  }
  const desc = (x: string, y: string) => (y > x ? 1 : y < x ? -1 : 0);
  const ordered = [...kept, ...byCourse.values()].sort((x, y) => desc(x.latest, y.latest));
  return (
    <View ref={fold.ref} onLayout={fold.onLayout} style={[{ gap: space.sm }, fold.style]}>
      {ordered.map((g, gi) => (
        <Card key={gi} style={LIST_CARD}>
          <ListSection title={g.title} count={g.items.length} open={fold.isOpen(`${g.courseId}|${g.blockId ?? ""}`)} onToggle={() => fold.toggle(`${g.courseId}|${g.blockId ?? ""}`)} actions={<SectionActions courseId={g.courseId} blockId={g.blockId} blockNo={g.blockId ? g.items[0]?.blockNo : undefined} title={g.title} parts={[shareSeries(g.items[0]?.series), g.items[0]?.courseTitle, g.blockId ? g.title : ""]} />} />
          {fold.isOpen(`${g.courseId}|${g.blockId ?? ""}`) && g.items.map((m) => {
            return (
              <CompactRow
                key={m.id}
                label={m.title}
                onPress={() => router.push((files ? { pathname: "/course/[id]", params: { id: m.courseId, mark: m.id, ...(m.blockId ? { block: m.blockId } : {}) } } : m.playable ? lessonHref(m.courseId, m.id) : `/course/${m.courseId}`) as never)}
                leading={
                  <View style={{ width: 42, alignItems: "center" }}>
                    {/* 和課程頁章節列同一套：連結教材＝官方 Logo；其他＝分享者大頭照（沒有就播放三角形），底下淡色時間長度（杜杜龍 2026-12-09） */}
                    <LessonLead lesson={{ sharerFace: m.sharerFace, sharerFaceUrls: m.sharerFaceUrls, sharer: m.sharer, kind: m.kind as never, iconType: m.iconType }} caption={m.minutes ? minutesText(m.minutes) : ""} />
                  </View>
                }
                title={m.title}
                meta={<LessonMetaLine lesson={m} showDate={m.showLessonDates} />}
                actions={
                  <RowButtons>
                    <RowAddToList target={{ kind: "lesson", ref: m.id, ref2: m.courseId }} title={m.title} />
                    <RowShare label={`分享：${m.title}`} onShare={() => shareLink(m.title, `/course/${m.courseId}`, [shareSeries(m.series), m.courseTitle, m.block, m.title])} />
                  </RowButtons>
                }
              />
            );
          })}
        </Card>
      ))}
    </View>
  );
}

export { centerListIds } from "./center-list-ids";
