import { useLocalSearchParams } from "expo-router";
import { useApi } from "@/state/session";
import { EmptyState, ErrorView, LoadingView, Screen } from "@/ui";
import { PublicListScreen } from "@/features/my-lists/public-list";
import { RecipePage } from "@/features/recipes/recipe-page";
import { chapterFromParams, CourseDetailScreen } from "../course/[id]";

/** 課程專屬網址：learn.hglobal1985.com/中心縮寫/英譯姓名-編號（網址列維持不變，內容就是課程介紹頁）。 */
export default function CourseUrl() {
  const { slug, name } = useLocalSearchParams<{ slug: string; name: string }>();
  // 別人分享的清單：/會員編號/網址名稱（會員編號含數字；中心縮寫不含數字，不會撞到；杜杜龍 2026-11-21）。
  if (/\d/.test(slug ?? "") && (slug ?? "").length >= 3) return <PublicListScreen number={slug!} slug={name!} notFound={<CourseUrlInner />} />; // 縮寫含數字的課程網址：不是清單就改查課程
  return <CourseUrlInner />;
}

function CourseUrlInner() {
  const params = useLocalSearchParams<{ slug: string; name: string; lesson?: string }>();
  const { slug, name, lesson } = params;
  const { data, error, loading, reload } = useApi<{ courseId?: string; recipeId?: string }>(`/short-links/${slug}/${name}`);
  if (loading && !data)
    return (
      <Screen header={false}>
        <LoadingView />
      </Screen>
    );
  if (!data)
    return (
      <Screen header={false}>
        {error && !/找不到|not_found|404/.test(error) ? <ErrorView message={error} onRetry={reload} /> : <EmptyState icon="link-outline" title="找不到這個網址" />}
      </Screen>
    );
  if (data.recipeId) return <RecipePage id={data.recipeId} />; // 食譜短網址 /icook/001（前綴在設定頁可改）
  return <CourseDetailScreen id={data.courseId!} lesson={lesson} chapter={chapterFromParams(params)} />;
}
