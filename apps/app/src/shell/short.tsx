/**
 * 短網址：/013、/013/5、/TW1234567、/icook/001…先問伺服器這是什麼（GET /at），再畫那一頁，網址不會變。
 * 也是「找不到這一頁」和「夫妻共用一個編號，選一位」的地方。
 */
import { usePathname } from "expo-router";
import { useEffect, type ComponentType } from "react";
import { View } from "react-native";
import { peek, useApi, warm as ahead } from "@kit/data";
import { go } from "@kit/layers";
import { Avatar, Button, EmptyState, ErrorView, lazyPart, ListRow, Loading, Screen, type LazyPart } from "@kit/ui";
import { asksAt, atMoved, atUrl, movedPath } from "@shared/routes.ts";
import type { At, AtKind } from "@shared/boot.ts";
import { useSearch } from "./search.ts";
import { Waiting } from "./waiting.tsx";

/** rest＝再後面那一段（雲端檔案的資料夾、檔案編號）。 */
export type ShortProps = { id: string; path: string; rest?: string };
/** 等的時候用外框認得的那一種：伺服器先畫好的內容要等這一頁真的出來才拿掉。 */
const page = (load: () => Promise<{ default: ComponentType<ShortProps> }>): LazyPart<ShortProps> => lazyPart(load, <Waiting />);
const PAGES: Partial<Record<AtKind, LazyPart<ShortProps>>> = {
  course: page(() => import("@/features/play/course-page")),
  series: page(() => import("@/features/find/series-page")),
  brand: page(() => import("@/features/find/brand-page")),
  center: page(() => import("@/features/centers/center-page")),
  person: page(() => import("@/features/people/person-page")),
  locker: page(() => import("@/features/locker/locker-page")),
  list: page(() => import("@/features/lists/list-page")),
  recipe: page(() => import("@/features/recipes/recipe-page")),
};
/** 手指碰到連結就先問好是什麼，那一頁的程式和內容一起拿：按下去就有畫面，不用問一樣等一樣。 */
export async function warm(path: string): Promise<unknown> {
  if (!asksAt(path)) return;
  await ahead(atUrl(path));
  const at = peek<At>(atUrl(path));
  at?.first.forEach((p) => void ahead(p));
  return at && PAGES[at.kind]?.load();
}
const NotFoundButtons = () => (
  <View style={{ gap: 10, alignSelf: "stretch", maxWidth: 320 }}>
    <Button label="回首頁" icon="home" onPress={() => go("/home", "replace")} />
    <Button label="看全部課程" icon="search" variant="secondary" onPress={() => go("/find", "replace")} />
  </View>
);
export default function ShortPage() {
  const path = usePathname();
  const search = useSearch();
  const moved = movedPath(path, search);
  const { data, fail, reload } = useApi<At>(!moved && asksAt(path, search) ? atUrl(path, search) : null, { fresh: 600 });
  const to = moved ?? (data?.to ? atMoved(data.to, path, search) : null);
  useEffect(() => {
    if (to) go(to, "replace");
  }, [to]);
  if (to) return <Loading />;
  const Page = data && PAGES[data.kind];
  if (Page) return <Page id={data.id} path={path} rest={data.rest} />;
  if (data?.kind === "pick")
    return (
      <Screen title="請選一位">
        {data.pick?.map((x) => <ListRow key={x.href} title={x.name} subtitle={x.sub} leading={<Avatar name={x.name} src={x.image} size={48} />} href={x.href} />)}
      </Screen>
    );
  if (fail && fail.status !== 404)
    return (
      <Screen title="寰宇行動大學">
        <ErrorView fail={fail} onRetry={() => void reload()} />
      </Screen>
    );
  if (!data && !fail && asksAt(path, search)) return <Waiting />;
  return (
    <Screen title="找不到這一頁">
      <EmptyState title="找不到這一頁" body="網址可能打錯了，或是這一頁已經拿掉。" action={<NotFoundButtons />} />
    </Screen>
  );
}
