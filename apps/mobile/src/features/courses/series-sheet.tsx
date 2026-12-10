import { useThumb } from "@/lib/thumb";
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { resolveUrl, type CourseDetail, type CourseSummary } from "@/api/client";
import { LessonLead } from "./lead-face";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { ErrorView, LoadingLadybug } from "@/ui";
import { ChapterList } from "./lesson-list";
import { eventDays } from "@/features/format";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { BrandCover, AppText, Button, SheetAction, SHEET_EXPAND_LABEL, SheetRow, SheetThumb, CardThumb } from "@/ui";
import { SheetIconBox } from "@/ui/sheet-row";
import { BottomSheet, SheetScroll } from "@/ui/bottom-sheet";
import { dateState, daysUntil, ribbonsFor } from "./ribbons";
import { useState } from "react";
import { useApi, useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { seriesOrdered } from "./sort";
import type { SheetTitleMode } from "./naming-modes";
import { useSeriesSettings } from "./series-settings";
import { afterSheetClose } from "@/lib/sheet-back";
import { lessonMarkHref } from "./share-mark";


/** 狀態標籤：與課程卡左邊緞帶同步的文字與顏色；沒有左緞帶時用右邊緞帶（倒數、進行中…）。 */
function StatusChip({ course }: { course: CourseSummary }) {
  const { member } = useSession();
  const { config } = useUiConfig();
  const [w, setW] = useState(0);
  const r = ribbonsFor(course, member, config);
  const rb = r.left ?? r.right;
  if (!rb) return null;
  // 尚未開始：膠囊正下方加小字「倒數 N 天」，寬度不超過膠囊（杜杜龍 2026-12-04）。
  const days = dateState(course) === "upcoming" ? daysUntil(course) : null;
  return (
    <View style={{ alignItems: "flex-start", gap: 2 }}>
      <View onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={[styles.chip, { backgroundColor: rb.bg }]}>
        <AppText variant="caption" style={{ color: rb.fg, fontWeight: "800" }} numberOfLines={1}>
          {rb.label}
        </AppText>
      </View>
      {days != null && w > 0 ? (
        <AppText variant="caption" numberOfLines={1} style={{ width: w, textAlign: "center", fontSize: 10, lineHeight: 12, fontWeight: "700", color: rb.bg }}>
          {`倒數 ${days} 天`}
        </AppText>
      ) : null}
    </View>
  );
}

/**
 * 清單的區塊選單（杜杜龍 2026-11-18）：清單有勾「顯示在上拉選單」的區塊時，點寰宇大學的小卡彈出這個。
 * 每列＝封面（手動上傳 > 品牌 logo > 預設圖）＋區塊名稱＋灰色數字（只顯示數量）；點一列進清單頁、自動捲到該區塊並展開。
 */
/**
 * 上拉選單的「0 教材」規則（杜杜龍 2026-11-24）：免費課程教材是 0 ＝ 隱藏、不列在上拉選單；付費課程就算教材是 0 也一律列出（讓人看得到有這門課）。
 * 管理員永遠看得到（淡化）。區塊（教材數加照片數）與卡片（教材數）同一條規則。
 */
// 例外（杜杜龍 2026-12-04）：「尚未開始」的課程教材還沒上傳是正常的，一律列出，訪客與學員才看得到即將開課的場次。
export const hideEmptyInSheet = (course: CourseSummary, count: number, admin: boolean) => !admin && !course.paid && count === 0 && dateState(course) !== "upcoming";
export const shownBlocks = (course: CourseSummary, admin: boolean) => course.blocks.filter((b) => !hideEmptyInSheet(course, b.count, admin));

export function BlockSheet({ course, onClose }: { course: CourseSummary; onClose: () => void }) {
  const thumb = useThumb();
  const admin = useSession().member?.role === "admin";
  const open = (block?: string) => {
    onClose();
    afterSheetClose(() => router.push(block ? { pathname: "/course/[id]", params: { id: course.id, block } } : `/course/${course.id}`));
  };
  return (
    <BottomSheet onClose={onClose} onExpand={() => open()} expandLabel={SHEET_EXPAND_LABEL}>
      <View style={styles.head}>
        <AppText variant="headline" style={{ flex: 1 }} numberOfLines={2}>
          {course.title}
        </AppText>
        <SheetAction onPress={() => open()} />
      </View>
      <SheetScroll>
        {shownBlocks(course, admin).map((b) => (
          <SheetRow
            key={b.id}
            accessibilityLabel={`${b.title}，有${b.count}個教材`}
            onPress={() => open(b.id)}
            faded={b.count === 0}
            leading={
              <SheetThumb>
                {b.coverUrl ? (
                  <Image source={{ uri: thumb(resolveUrl(b.coverUrl), 120) }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : b.brand ? (
                  <BrandCover brand={b.brand} fill />
                ) : (
                  <CardThumb kind="course" id={course.id} />
                )}
              </SheetThumb>
            }
            title={b.title}
            count={b.count}
          />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/**
 * 系列裡只有一張教材卡時的上拉選單（杜杜龍 2026-11-20）：內容＝這張卡自己的內容，順序「區塊 > 教材」二者則一——
 * 有區塊就用 BlockSheet（呼叫端判斷），沒有區塊就列出教材；點一列進這張卡的頁面。
 * `only`＝只列這幾堂（章節也可以）：課程頁「我的上台」本人上台兩堂以上時用（杜杜龍 2026-12-10），點一堂一樣跳過去並金框高光。
 */
export function MaterialsSheet({ course, onClose, only }: { course: CourseSummary; onClose: () => void; only?: string[] }) {
  const { c } = useTheme();
  const { data, error, loading, reload } = useApi<CourseDetail>(`/courses/${course.id}`);
  const open = () => {
    onClose();
    afterSheetClose(() => router.push(`/course/${course.id}`));
  };
  // 點某一個教材（杜杜龍 2026-12-08）：進課程頁後自動捲到那一列並金框高光（share-mark.tsx，和「我的上台」同一套）。
  const openLesson = (lessonId: string) => {
    onClose();
    afterSheetClose(() => router.push(lessonMarkHref(course.id, data?.lessons ?? [], lessonId)));
  };
  const items = (data?.lessons ?? []).filter((l) => (only ? only.includes(l.id) : l.material && !l.section && !l.full && (l.ready || data?.can?.edit)));
  return (
    <BottomSheet onClose={onClose} onExpand={open} expandLabel={SHEET_EXPAND_LABEL}>
      <View style={styles.head}>
        <AppText variant="headline" style={{ flex: 1 }} numberOfLines={2}>
          {course.title}
        </AppText>
        <SheetAction onPress={open} />
      </View>
      <SheetScroll>
        {loading && !data ? <LoadingLadybug /> : null}
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {data && items.length === 0 && !only ? <ChapterList course={data} /> : null}
        {items.map((l) => (
          <SheetRow
            key={l.id}
            accessibilityLabel={l.title}
            onPress={() => openLesson(l.id)}
            leading={<SheetIconBox><LessonLead lesson={l} marks={lessonMarks(l, data!)} done={!!l.completed && !l.locked} locked={!!l.locked} logoSize={36} /></SheetIconBox>}
            title={l.title}
          />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

/** 「還有 N 個梯次」：從下方彈出，列出同系列所有梯次（日期＋狀態），點一列進入那一場的課程頁。 */
/** 上拉選單的名稱移除設定的重複文字（多個用「、」分開）；全部被移除就保留原名稱。 */
export function stripText(name: string, strip: string): string {
  const out = strip.split(/[、,，]/).map((x) => x.trim()).filter(Boolean).reduce((t, w) => t.split(w).join(""), name).replace(/\s+/g, " ").trim();
  return out || name;
}

/** 上拉選單的日期：全形「～」換成半形「~」（窄很多），讓日期一列放得下。 */
function sheetDate(x: CourseSummary, currentId?: string, mode: SheetTitleMode = "date", seq?: number): string {
  // 命名規則和子課程網址共用（naming-modes.ts，杜杜龍 2026-12-09）：依序數字＝第N梯（依活動日期先後）、年份、年月、年月日（多天顯示起訖）。
  const d = mode === "number" && seq ? `第${seq}梯` : !x.eventStart ? "未設定日期" : mode === "year" ? `${x.eventStart.slice(0, 4)}年` : mode === "month" ? `${x.eventStart.slice(0, 4)}年${Number(x.eventStart.slice(5, 7))}月` : eventDays(x.eventStart, x.eventEnd).replace("～", "~");
  return `${d}${x.id === currentId ? "（目前顯示）" : ""}`;
}

export function SeriesSheet({ title, items, onClose, onPick, currentId, showAllSeries }: { title: string; items: CourseSummary[]; onClose: () => void; onPick?: (c: CourseSummary) => void; currentId?: string; showAllSeries?: string }) {
  const thumb = useThumb();
  const admin = useSession().member?.role === "admin";
  const links = useApi<{ kind: string; value: string; slug: string }[]>(showAllSeries ? "/short-links" : null);
  const opt = useSeriesSettings().sheetOf(showAllSeries ?? "");
  // 依序數字：依活動日期先後（舊→新）編號，和子課程網址的 /1、/2 同一個順序。
  const seqOf = new Map([...items].filter((x) => !x.isList).sort((a, b) => (a.eventStart ?? "9999").localeCompare(b.eventStart ?? "9999")).map((x, i) => [x.id, i + 1])); // 杜杜龍 2026-12-04：每個系列可指定上拉選單標題（日期／教材名稱）與排序方向
  /** 顯示該系列全部梯次（全部展開）：有設定短網址就用短網址，沒有用 /series/系列名稱。 */
  const showAll = () => {
    onClose();
    const slug = links.data?.find((l) => l.kind === "series" && l.value === showAllSeries)?.slug;
    afterSheetClose(() => router.push(slug ? `/${slug}` : `/series/${encodeURIComponent(showAllSeries ?? "")}`));
  };
  return (
    <BottomSheet onClose={onClose} onExpand={showAllSeries ? showAll : undefined} expandLabel={SHEET_EXPAND_LABEL}>
      <View style={styles.head}>
        <AppText variant="headline" style={{ flex: 1 }} numberOfLines={2}>
          {title}
        </AppText>
        {showAllSeries ? <SheetAction onPress={showAll} /> : null}
      </View>
      <SheetScroll>
        {seriesOrdered(items, opt.order).filter((x) => !hideEmptyInSheet(x, x.materialCount, admin)).map((x) => (
          <SheetRow
            key={x.id}
            accessibilityLabel={`${x.title} ${x.eventStart ?? ""}`}
            onPress={() => {
              onClose();
              afterSheetClose(() => (onPick ? onPick(x) : router.push(`/course/${x.id}`)));
            }}
            leading={
              <SheetThumb>
                {x.brand ? <BrandCover brand={x.brand} fill /> : x.coverUrl || x.edmUrl ? <Image source={{ uri: thumb(resolveUrl((x.coverUrl || x.edmUrl) as string), 120) }} style={StyleSheet.absoluteFill} resizeMode="cover" /> : <CardThumb kind="course" id={x.id} />}
              </SheetThumb>
            }
            // 素材：清單卡名稱＋素材數量（只顯示數字）；課程梯次：日期＋名稱＋狀態標籤（杜杜龍 2026-11-18）
            title={x.isList ? stripText(x.title, opt.strip) : opt.title === "name" ? stripText(x.title, opt.strip) : sheetDate(x, currentId, opt.title, seqOf.get(x.id))}
            subtitle={x.isList ? undefined : opt.title === "name" ? sheetDate(x, currentId) : stripText(x.title, opt.strip)}
            fitTitle={!x.isList && opt.title !== "name"}
            fitSubtitle={!x.isList && opt.title === "name"}
            count={x.isList ? x.materialCount : undefined}
            right={x.isList ? undefined : <StatusChip course={x} />}
          />
        ))}
      </SheetScroll>
      <Button variant="cancel" label="關閉" onPress={onClose} fullWidth />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, maxWidth: 120 },
  matTag: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "#FFD43B" },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
