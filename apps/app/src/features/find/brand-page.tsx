/** 品牌頁：掛這個品牌的課，和底下全部的教材（可以只看影片、檔案…）。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { api, useMore, withQuery } from "@kit/data";
import { amountText, CardRow, Cover, CourseTile, LessonLine, PageHead, useHeadRatio } from "@kit/content";
import { useStay } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, Chips, EmptyState, ErrorView, fromPic, Img, List, Loading, LoadingRow, Screen, Section, shareIcon, shareLink, TopBarButton } from "@kit/ui";
import type { LessonRow } from "@shared/content.ts";
import { count } from "@shared/text.ts";
import { ROW_KINDS, type BrandPage as Page, type RowKind } from "@shared/walk/find.ts";
import type { ShortProps } from "@/shell/short.tsx";
import { AddButton } from "../lists/add.tsx";
import { FollowButton } from "./follow.tsx";

export default function BrandPage({ id }: ShortProps) {
  const { c, sz } = useTheme();
  const [kind, setKind] = useStay<RowKind | "all">("kind", "all");
  const [head, setHead] = useState<Page | null>(null);
  const url = withQuery(`/brands/${id}`, { kind: kind === "all" ? null : kind });
  const { items, first, fail, loading, more, loadingMore, reload } = useMore<LessonRow>(url);
  const d = (first as Page | undefined) ?? head;
  const ratio = useHeadRatio();
  // 換一種看的時候，上面那一段留著不要閃。
  if (first && first !== (head as unknown)) setHead(first as unknown as Page);
  useEffect(() => void api("POST", "/view", { kind: "brand", id }).catch(() => undefined), [id]);
  if (!d)
    return (
      <Screen title="品牌" up="/find">
        {fail ? <ErrorView fail={fail} onRetry={reload} /> : <Loading />}
      </Screen>
    );
  const total = d.kinds.reduce((n, k) => n + k.n, 0);
  return (
    <Screen title={d.name} up="/find" width="wide" onRefresh={reload} right={<TopBarButton icon={shareIcon()} label="分享" onPress={() => shareLink({ title: d.name, url: d.path })} />}>
      <PageHead
        cover={<Cover pic={d.pic ?? d.logo} logo={!d.pic} title={d.name} tint="blue" w={460} ratio={ratio} eager />}
        logo={
          d.logo && d.pic ? (
            <View style={{ width: sz(64), height: sz(64), borderRadius: 14, padding: 6, backgroundColor: d.logo.logo?.color || c.surface, borderWidth: 1, borderColor: c.border }}>
              <Img {...fromPic(d.logo)} w={64} fill fit="contain" />
            </View>
          ) : null
        }
        title={d.name}
        lines={[[d.courses.length ? `${d.courses.length} 門課程` : "", amountText(total, 0)].filter(Boolean).join("・"), d.views ? `${count(d.views)} 次點閱` : null]}
        actions={
          <>
            <AddButton what={{ kind: "brand", id: d.id }} title={d.name} />
            <FollowButton kind="brand" id={d.id} follow={d.follow} path={url} />
            {d.edit ? <Button size="small" variant="secondary" icon="create-outline" label="編輯品牌" href={`/admin/brands?id=${d.id}`} /> : null}
          </>
        }
      />
      {d.courses.length ? (
        <Section title="課程" count={d.courses.length} look="plain">
          <CardRow>
            {d.courses.map((x) => (
              <CourseTile key={x.id} card={x} width={232} />
            ))}
          </CardRow>
        </Section>
      ) : null}
      <Section title="教材" count={total} look="plain">
        {d.kinds.length > 1 ? <Chips scroll value={kind} onChange={setKind} options={[{ key: "all", label: "全部", count: total }, ...d.kinds.map((k) => ({ key: k.kind, label: ROW_KINDS[k.kind], count: k.n }))]} /> : null}
        {loading ? (
          <LoadingRow />
        ) : (
          <List items={items} keyOf={(r) => r.id} rowHeight={84} more={more} empty={<EmptyState compact title="這個品牌還沒有教材" />} render={(r) => <LessonLine row={r} action={<AddButton what={{ kind: "lesson", id: r.id }} title={r.title} />} />} />
        )}
        {loadingMore ? <LoadingRow /> : null}
      </Section>
    </Screen>
  );
}
