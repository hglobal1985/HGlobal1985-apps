/**
 * 短網址：/013、/013/5、/TW（中心）、/TW1234567（個人頁）…先問伺服器這是誰，再畫那一頁，網址不會變。
 * 也是「找不到這一頁」的地方。
 */
import { usePathname } from "expo-router";
import { useEffect } from "react";
import { useApi } from "@kit/data";
import { go } from "@kit/layers";
import { Button, EmptyState, ErrorView, lazyPage, Loading, Screen } from "@kit/ui";
import { movedPath } from "@shared/routes.ts";
import type { At } from "@shared/boot.ts";

type Page = { id: string; path: string };
const PAGES = {
  course: lazyPage<Page>(() => import("@/features/play/course-page")),
  series: lazyPage<Page>(() => import("@/features/find/series-page")),
  center: lazyPage<Page>(() => import("@/features/centers/center-page")),
  person: lazyPage<Page>(() => import("@/features/people/person-page")),
} as const;

export default function ShortPage() {
  const path = usePathname();
  const moved = movedPath(path);
  const { data, fail, reload } = useApi<At>(moved ? null : `/at?path=${encodeURI(path)}`, { fresh: 600 });
  const to = moved ?? data?.to ?? null;
  useEffect(() => {
    if (to) go(to, "replace");
  }, [to]);
  if (to) return <Loading />;
  if (data && data.kind !== "none") {
    const Page = PAGES[data.kind];
    return <Page id={data.id} path={path} />;
  }
  if (fail && fail.status !== 404)
    return (
      <Screen title="寰宇行動大學">
        <ErrorView fail={fail} onRetry={() => void reload()} />
      </Screen>
    );
  if (!data && !fail) return <Loading />;
  return (
    <Screen title="找不到這一頁">
      <EmptyState title="找不到這一頁" body="網址可能打錯了，或是這一頁已經拿掉。" action={<Button label="去找課" icon="search" onPress={() => go("/find", "replace")} />} />
    </Screen>
  );
}
