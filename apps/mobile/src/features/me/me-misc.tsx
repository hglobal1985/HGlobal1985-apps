import { router } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import type { CourseSummary, LibraryMine, Order } from "@/api/client";
import { LIST_CARD } from "@/features/courses/compact-row";
import { OrderCard } from "@/features/orders/order-card";
import { OrderSheet } from "@/features/orders/order-sheet";
import { PersonCourseRow, PersonLessonRow, type PersonLesson } from "@/features/people/people-rows";
import { successHref, type SuccessCourse } from "@/features/courses/share-mark";
import { trackFeature } from "@/lib/feature-track";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, LoadingView } from "@/ui";
import { BookcaseKeyCard } from "./me-achievements";
import { SharerPhotoPanel } from "@/features/admin/person-photo";

/** 自己的個人頁資料（/people?sub=自己）：「我」頁的上台、留言兩格讀這一份。 */
export type MyPeople = {
  sharer: { lessons: PersonLesson[]; courses: number } | null;
  learner: { comments: { id: string; courseId: string; courseTitle: string; body: string; at: string }[] } | null;
};

/** 報名紀錄格（原設定 › 訂單紀錄頁，杜杜龍 2026-12-07 更名並併入「我」、舊頁永久移除；只在網頁版，Apple／Google 規範）。 */
export function OrdersPanel() {
  useEffect(() => trackFeature("orders_view"), []);
  const { data, error, loading, reload } = useApi<Order[]>("/orders");
  const [preview, setPreview] = useState<Order | null>(null);
  if (error && !data) return <ErrorView message={error} onRetry={reload} />;
  if (loading && !data) return <LoadingView />;
  return (
    <View style={{ gap: space.md }}>
      {data && !data.length ? <EmptyState icon="receipt-outline" title="還沒有報名紀錄" /> : null}
      {data?.map((o) => <OrderCard key={o.id} order={o} plain onPress={() => setPreview(o)} />)}
      {preview ? <OrderSheet order={preview} onClose={() => setPreview(null)} /> : null}
    </View>
  );
}

/**
 * 上台格（杜杜龍 2026-12-10：和課程頁「我的上台」兩邊要同步）：
 * 一門課一組——上面是課程（和「我的上台」同一份資料 `/my/success-path`、同順序、同一張封面，點了跳到上台的那一堂），
 * 底下列出自己在這門課上台的那幾堂（個人頁同一套列：縮圖＋長度、加入清單、分享；點了跳到那一堂並金色高光）。
 */
export function StagePanel({ p }: { p: { data?: MyPeople; error: string | null; loading: boolean; reload: () => void } }) {
  const { c } = useTheme();
  // 分享者本人可以自己管理人物照（杜杜龍 2026-12-07）：和設定頁、音檔編輯頁同一個上傳裁切元件與規則，原始照片同步進相簿。
  const mine = useApi<{ names: string[] }>("/my/sharer-names");
  const path = useApi<{ courses: (CourseSummary & SuccessCourse)[] }>("/my/success-path");
  if (p.error && !p.data) return <ErrorView message={p.error} onRetry={p.reload} />;
  if (path.error && !path.data) return <ErrorView message={path.error} onRetry={path.reload} />;
  if ((p.loading && !p.data) || (path.loading && !path.data)) return <LoadingView />;
  const list = p.data?.sharer?.lessons ?? [];
  const groups = stageGroups(path.data?.courses ?? [], list);
  const names = mine.data?.names ?? [];
  const photos = names.length ? (
    <Card style={{ gap: space.md }}>
      {names.map((n) => <SharerPhotoPanel key={n} name={n} library={false} />)}
    </Card>
  ) : null;
  if (!groups.length) return <View style={{ gap: space.md }}>{photos}<EmptyState icon="mic-outline" title="還沒有上台紀錄" body="管理員把你綁定為上台者後，你上台的教材會出現在這裡。" /></View>;
  return (
    <View style={{ gap: space.md }}>
      {photos}
      {groups.map((g) => (
        <Card key={g.id} style={LIST_CARD}>
          <PersonCourseRow
            course={{ id: g.id, title: g.title, coverUrl: g.coverUrl }}
            tile={g.course}
            meta={`上台 ${g.lessons.length} 堂`}
            href={successHref(g.course ?? { id: g.id, shareBlock: g.lessons[0]?.block, shareLesson: g.lessons[0]?.id }) as never}
          />
          {g.lessons.length ? (
            <View style={{ marginLeft: space.md, borderLeftWidth: 2, borderColor: c.border }}>
              {g.lessons.map((l) => <PersonLessonRow key={l.id} l={l} />)}
            </View>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

/** 上台分組：照「我的上台」的課程順序，每門課底下放那門課自己上台的教材；萬一有教材的課不在「我的上台」裡，也接在後面列出，不會漏。 */
function stageGroups(courses: (CourseSummary & SuccessCourse)[], lessons: PersonLesson[]) {
  const out = courses.map((course) => ({ id: course.id, title: course.title, coverUrl: course.coverUrl as string | null, course: course as (CourseSummary & SuccessCourse) | undefined, lessons: lessons.filter((l) => l.courseId === course.id) }));
  const known = new Set(courses.map((x) => x.id));
  for (const l of lessons) {
    if (known.has(l.courseId)) continue;
    known.add(l.courseId);
    out.push({ id: l.courseId, title: l.courseTitle, coverUrl: l.coverUrl ?? null, course: undefined, lessons: lessons.filter((x) => x.courseId === l.courseId) });
  }
  return out;
}

/** 留言格：自己在課程留過的言，點一則進那門課。 */
export function CommentsPanel({ p }: { p: { data?: MyPeople; error: string | null; loading: boolean; reload: () => void } }) {
  const { c } = useTheme();
  if (p.error && !p.data) return <ErrorView message={p.error} onRetry={p.reload} />;
  if (p.loading && !p.data) return <LoadingView />;
  const list = p.data?.learner?.comments ?? [];
  if (!list.length) return <EmptyState icon="chatbubble-outline" title="還沒有留言" />;
  return (
    <Card style={LIST_CARD}>
      {list.map((m) => (
        <Pressable key={m.id} accessibilityRole="button" onPress={() => router.push(`/course/${m.courseId}`)} style={[styles.row, { borderColor: c.border }]}>
          <AppText>{m.body}</AppText>
          <AppText variant="caption" tone="muted">{`${m.courseTitle}·${m.at.slice(0, 10)}`}</AppText>
        </Pressable>
      ))}
    </Card>
  );
}

/** 我的書櫃格：已解鎖＝進入書櫃；還沒解鎖＝顯示鑰匙進度（獲得指定數量的徽章）。 */
export function BookcasePanel({ lib, earned }: { lib: { data?: LibraryMine; error: string | null; loading: boolean; reload: () => void }; earned: number }) {
  if (lib.error && !lib.data) return <ErrorView message={lib.error} onRetry={lib.reload} />;
  if (lib.loading && !lib.data) return <LoadingView />;
  if (lib.data?.library)
    return (
      <Card style={{ gap: space.sm }}>
        <AppText variant="headline">{lib.data.library.title || "我的書櫃"}</AppText>
        <AppText variant="callout" tone="muted">個人專屬頁面：書架、影片、簡報、連結，可設密碼。{`已被瀏覽 ${lib.data.library.views} 次`}</AppText>
        <Button label="打開我的書櫃" icon="library-outline" onPress={() => router.push("/library")} fullWidth />
      </Card>
    );
  return <BookcaseKeyCard earned={earned} />;
}

const styles = StyleSheet.create({
  row: { paddingVertical: space.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth, gap: 2 },
});
