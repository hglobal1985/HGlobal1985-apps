import type React from "react";
import { router } from "expo-router";
import { View } from "react-native";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";
import { CompactRow, MetaLine, RowButtons } from "@/features/courses/compact-row";
import { successHref } from "@/features/courses/share-mark";
import { centerTitle, eventDays } from "@/features/format";
import { RowAddToList } from "@/features/my-lists/add-to-list";
import { ListCover } from "@/features/my-lists/list-cover";
import { lessonHref } from "@/lib/lesson-href";
import { shareLink } from "@/lib/share";
import { radius } from "@/theme/tokens";
import { RowThumb } from "@/ui/row-thumb";
import { lessonMarks } from "@/ui/thumb-corner-mark";
import { RowShare } from "@/features/courses/material-rows";
import { TileCover } from "@/features/courses/series-tile";
import { UNCATEGORIZED, type CourseSummary } from "@/api/client";

/**
 * 會員個人頁的列表模組（杜杜龍 2026-12-06）：分享者教材、學習中／已完成課程、播放清單三種列，
 * 一律走「教材列」同一套長相（CompactRow）：右側「加入我的最愛」＋「分享」鈕；教材左邊是播放圖示、
 * 課程是課程封面、播放清單是用戶自訂封面（沒有就預設圖）。要改個人頁列表的樣子只改這個檔案。
 */
const ORIGIN = "https://learn.hglobal1985.com";

/** 縮圖右上角小圖示的旗標（後端 short-rules.ts 的 lessonMarkFlags，全站同一份）。 */
export type PersonLesson = { coverUrl?: string | null; block: string | null; id: string; courseId: string; courseTitle: string; /** 課程所屬系列名稱（沒有＝空字串）。 */ series?: string; title: string; eventDate: string | null; minutes?: number; isSpeaker?: boolean; isSummary?: boolean; isShorts?: boolean; isFile?: boolean; isAudio?: boolean; hostUnit?: string };
/** meta：換掉標題下方的小字（例如「我」頁播放紀錄的播放時間與進度，杜杜龍 2026-12-15）；沒給＝活動日期。 */
/**
 * 全站「教材列」模組（杜杜龍 2026-12-15：課程 › 列表每一列也套用「我」頁上台同一個模組）。
 * thumb：縮圖上的額外狀態（鎖頭、檔案大小、已完成勾勾、已算好的小圖示）；onPress：換掉點一列的動作。
 */
export function PersonLessonRow({ l, meta, thumb, onPress, bare }: { l: PersonLesson; meta?: React.ReactNode; thumb?: { locked?: boolean; lockLabel?: string; fileBytes?: number | null; completed?: boolean; marks?: ReturnType<typeof lessonMarks> }; onPress?: () => void; /** 只當選項用（例：聊天 ＋ › 課程教材）：不顯示加入最愛、分享鈕。 */ bare?: boolean }) {
  return (
    <CompactRow
      kicker={crumbOf(l) ? <SeriesCrumb series={crumbOf(l)} course={l.courseTitle} /> : null}
      leading={<RowThumb url={l.coverUrl} courseId={l.courseId} minutes={l.minutes} marks={thumb?.marks ?? lessonMarks(l, { hostUnit: l.hostUnit })} locked={thumb?.locked} lockLabel={thumb?.lockLabel} fileBytes={thumb?.fileBytes} completed={thumb?.completed} />}
      title={l.title}
      titleLines={2}
      meta={meta ?? <MetaLine date={l.eventDate ? eventDays(l.eventDate, null) : undefined} text={crumbOf(l) ? undefined : l.courseTitle} />}
      actions={
        bare ? undefined : <RowButtons>
          <RowAddToList target={{ kind: "lesson", ref: l.id, ref2: l.courseId }} title={l.title} />
          <RowShare label={`分享：${l.title}`} onShare={() => shareLink(l.title, `${ORIGIN}${lessonHref(l.courseId, l.id)}`, [l.courseTitle, l.title])} />
        </RowButtons>
      }
      onPress={onPress ?? (() => router.push(successHref({ id: l.courseId, shareBlock: l.block, shareLesson: l.id }) as never))} // 和「我的上台」同一組：展開區塊、捲到那一列、金色高光
    />
  );
}

export function PersonCourseRow({ course, tile, meta, href, onPress, bare }: {
  /** 換掉點一列的動作。 */ onPress?: () => void;
  /** 只當選項用：不顯示加入最愛、分享鈕。 */ bare?: boolean;
  course: { id: string; title: string; coverUrl?: string | null; /** 課程總長度（分鐘）：有就在縮圖右下角顯示時間。 */ minutes?: number };
  /** 有完整課程資料時：縮圖改用課程頁卡片同一張封面（`TileCover`：自己的封面＞系列封面＞EDM），各處同一門課長得一樣（杜杜龍 2026-12-10）。 */
  tile?: CourseSummary;
  /** 標題下方的小字（例如「上台 3 堂」）。 */
  meta?: string;
  /** 點了去哪裡（預設進課程頁；「上台」用 successHref 跳到上台的那一堂並金色高光）。 */
  href?: Parameters<typeof router.push>[0];
}) {
  return (
    <CompactRow
      leading={
        tile ? (
          <RowThumb courseId={course.id} minutes={course.minutes}>
            <TileCover rep={tile} width={96} height={54} flat={false} inSeries={false} title={course.title} />
          </RowThumb>
        ) : (
          <RowThumb url={course.coverUrl} courseId={course.id} minutes={course.minutes} />
        )
      }
      title={course.title}
      titleLines={2}
      meta={meta ? <MetaLine text={meta} /> : undefined}
      actions={
        bare ? undefined : <RowButtons>
          <RowAddToList target={{ kind: "course", ref: course.id }} title={course.title} />
          <RowShare label={`分享：${course.title}`} onShare={() => shareLink(course.title, `${ORIGIN}/course/${course.id}`)} />
        </RowButtons>
      }
      onPress={onPress ?? (() => router.push(href ?? (`/course/${course.id}` as never)))}
    />
  );
}

export type PersonList = { title: string; url: string; count: number; coverMode: never; coverUrl: string | null; coverBgUrl: string | null; coverColor?: string | null; coverText?: string | null };
export function PersonListRow({ l }: { l: PersonList }) {
  return (
    <CompactRow
      leading={<View style={{ width: 96, borderRadius: radius.sm, overflow: "hidden" }}><ListCover mode={l.coverMode} imageUrl={l.coverUrl} bgUrl={l.coverBgUrl} color={l.coverColor} title={l.title} text={l.coverText} height={54} minFont={8} radius={radius.sm} /></View>}
      title={l.title}
      titleLines={2}
      meta={<MetaLine text={`${l.count} 項`} />}
      actions={<RowButtons><RowShare label={`分享清單：${l.title}`} onShare={() => shareLink(l.title, `${ORIGIN}${l.url}`)} /></RowButtons>}
      onPress={() => router.push(l.url as never)}
    />
  );
}

/**
 * 第一行最前面要寫什麼（杜杜龍 2026-12-13）：有系列＝系列名稱；沒有系列（空白或「未分類」）＝主辦中心（複選時取第一個，用 centerTitle 的中心名稱）；
 * 兩個都沒有＝不顯示這一行。
 */
function crumbOf(l: PersonLesson): string {
  const s = (l.series ?? "").trim();
  if (s && s !== UNCATEGORIZED) return s;
  const host = (l.hostUnit ?? "").split(/[,，、]/).map((x) => x.trim()).find(Boolean);
  return host ? centerTitle(host) : "";
}
/**
 * 教材列第一行的「系列 › 課程」（杜杜龍 2026-12-13 從十款選 G 款）：系列名稱淡灰、課程名稱綠色粗體，強制一行；
 * 課程名稱移到這一行後，下排只留日期。沒有系列的課程不顯示這一行，課程名稱照舊寫在日期旁邊。
 */
function SeriesCrumb({ series, course }: { series: string; course: string }) {
  const { c } = useTheme();
  return (
    <AppText variant="caption" numberOfLines={1} style={{ color: c.textMuted, marginBottom: 1 }}>
      {series}
      {" › "}
      {/* 課程名稱拿掉和前面重複的系列名稱（「海外旅遊特攻營 › 第4屆」，杜杜龍 2026-12-13）；拿光就保留原名。 */}
      <AppText variant="caption" style={{ color: c.accentText, fontWeight: "800" }}>{course.split(series).join("").trim() || course}</AppText>
    </AppText>
  );
}
