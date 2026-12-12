import { useLocalSearchParams } from "expo-router";
import { useEffect } from "react";
import { Platform } from "react-native";
import { cachedGet } from "@/api/client";
import { useApi } from "@/state/session";
import { EmptyState, ErrorView, LoadingView, Screen } from "@/ui";
import { lazyPart } from "@/lib/lazy-part";
import { PublicListScreen } from "@/features/my-lists/public-list";
import { RecipePage } from "@/features/recipes/recipe-page";
import { chapterFromParams, CourseDetailScreen } from "../course/[id]";

/** 會員書櫃（/會員編號/bookcase）：只有打開書櫃網址才下載。 */
/** 會員的 Line儲存櫃（/國碼＋會員編號/LINE，杜杜龍 2026-12-12）：只有打開這種網址才下載。 */
const LockerCodeScreen = lazyPart(() => import("@/features/locker/locker-code-page"), "LockerCodeScreen", <LoadingView />);
/** Line儲存櫃單一檔案的會員編號網址（/TW9475831/2026a001，杜杜龍 2026-12-12）：只有打開這種網址才下載。 */
const LockerNoScreen = lazyPart(() => import("@/features/locker/locker-no-page"), "LockerNoScreen", <LoadingView />);
const LibraryScreen = lazyPart(() => import("@/features/library/library-view"), "LibraryScreen", <LoadingView />);

/**
 * 已知是課程（不是會員清單）的網址（杜杜龍 2026-12-04 健康檢查）：縮寫含數字的課程網址（例如 /136/…）以前每次進來都先查一次清單、
 * 等它回「找不到」才查課程，多等一來一回；查到是課程就記下來（記憶體＋本機），下次直接開課程。
 */
const COURSE_URLS_KEY = "hglobal:learn:course-urls";
const courseUrls: Set<string> = (() => {
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") return new Set(JSON.parse(localStorage.getItem(COURSE_URLS_KEY) ?? "[]") as string[]);
  } catch {
    /* 讀不到就從空的開始 */
  }
  return new Set<string>();
})();
function rememberCourseUrl(key: string) {
  if (courseUrls.has(key)) return;
  courseUrls.add(key);
  try {
    if (Platform.OS === "web" && typeof localStorage !== "undefined") localStorage.setItem(COURSE_URLS_KEY, JSON.stringify([...courseUrls].slice(-100)));
  } catch {
    /* 存不了也沒關係 */
  }
}

/** 課程專屬網址：learn.hglobal1985.com/中心縮寫/編號（網址列維持不變，內容就是課程介紹頁）。 */
export default function CourseUrl() {
  const { slug, name } = useLocalSearchParams<{ slug: string; name: string }>();
  if ((name ?? "").toLowerCase() === "bookcase" && /\d/.test(slug ?? "")) return <LibraryScreen number={(slug ?? "").toLowerCase()} />;
  if ((name ?? "").toLowerCase() === "line" && /^[A-Za-z]{2}\d{3,15}(-\d)?$/.test(slug ?? "")) return <LockerCodeScreen code={slug!} />;
  if (/^\d{4}(-[0-9a-z]{3,8}|[a-z]{1,3}\d{3})$/i.test(name ?? "") && /^[A-Za-z]{2}\d{3,15}(-\d)?$/.test(slug ?? "")) return <LockerNoScreen code={slug!} no={name!} />;
  return <CourseOrList />;
}

function CourseOrList() {
  const { slug, name } = useLocalSearchParams<{ slug: string; name: string }>();
  // 別人分享的清單：/會員編號/網址名稱（會員編號含數字；中心縮寫不含數字，不會撞到；杜杜龍 2026-11-21）。
  const maybeList = /\d/.test(slug ?? "") && (slug ?? "").length >= 3 && !courseUrls.has(`${slug}/${name}`);
  useEffect(() => {
    // 查清單的同時先把課程網址也查起來：萬一不是清單，課程頁可以馬上接著顯示。
    if (maybeList) cachedGet(`/short-links/${slug}/${name}`, 10_000).catch(() => undefined);
  }, [maybeList, slug, name]);
  if (maybeList) {
    return <PublicListScreen number={slug!} slug={name!} notFound={<CourseUrlInner />} />; // 縮寫含數字的課程網址：不是清單就改查課程
  }
  return <CourseUrlInner />;
}

function CourseUrlInner() {
  const params = useLocalSearchParams<{ slug: string; name: string; lesson?: string; block?: string; b?: string; mark?: string }>();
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
  if (/\d/.test(slug ?? "")) rememberCourseUrl(`${slug}/${name}`);
  if (data.recipeId) return <RecipePage id={data.recipeId} />; // 食譜短網址 /icook/001（前綴在設定頁可改）
  return <CourseDetailScreen id={data.courseId!} lesson={lesson} block={params.block} blockNo={params.b} mark={params.mark} chapter={chapterFromParams(params)} />;
}
