import { useState } from "react";
import { View } from "react-native";
import { canUseSuperPage } from "@/features/perm/access";
import { api, type CourseDetail, type ListUrlItem } from "@/api/client";
import { ShortLinkRow, type ShortLinkItem } from "@/features/course-edit/short-link-row";
import { ShortLinkSheet } from "@/features/admin-parts";
import { useApi, useSession } from "@/state/session";
import { space } from "@/theme/tokens";
import { AppText, Button, Card, EmptyState, ErrorView, ListRow, LoadingView, NoticeBox, Screen, Section } from "@/ui";
import { flashText } from "@/ui/flash-notice";

const GROUPS: { kind: ShortLinkItem["kind"]; title: string; hint: string }[] = [
  { kind: "center", title: "中心", hint: "中心專屬頁的短網址；也是課程專屬網址的前段（中心縮寫/主講人英文名-001）。" },
  { kind: "category", title: "分類", hint: "分類清單頁的短網址。" },
  { kind: "series", title: "系列", hint: "系列頁的短網址。" },
];

/** 設定 > 短網址（只有超級管理員）：所有分類、系列、中心的短網址集中在這裡設定；課程頁與中心編輯面板不再放短網址。 */
export default function ShortLinksScreen() {
  const { member } = useSession();
  const isSuper = canUseSuperPage(member, "admin/short-links"); // 內建只有超級管理員；超級管理員可另外開放（功能權限模組）
  const { data, error, loading, reload } = useApi<ShortLinkItem[]>(isSuper ? "/admin/short-links" : null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ tone: "success" | "danger"; text: string } | null>(null);
  if (!isSuper)
    return (
      <Screen header={false}>
        <EmptyState icon="lock-closed-outline" title="只有超級管理員可以設定短網址" />
      </Screen>
    );
  const backfill = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await api<{ total: number }>("POST", "/admin/course-urls/backfill");
      setMsg({ tone: "success", text: `已補齊，目前共有 ${r.total} 門課程有專屬網址` });
    } catch (e) {
      setMsg({ tone: "danger", text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Screen header={false}>
      {loading && !data ? <LoadingView /> : null}
      {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
      {data
        ? GROUPS.map((g) => {
            const items = data.filter((i) => i.kind === g.kind);
            return (
              <Section fold key={g.kind} title={`${g.title}短網址`} action={<AppText variant="headline" tone="muted" accessibilityLabel={`共 ${items.length} 個`}>{`（${items.length}）`}</AppText>}>
                <AppText variant="callout" tone="muted">
                  {g.hint}
                </AppText>
                <Card>
                  <View style={{ gap: space.md }}>
                    {items.length ? items.map((i) => <ShortLinkRow key={`${i.kind}:${i.value}`} item={i} onChanged={reload} />) : <AppText variant="callout" tone="muted">還沒有{g.title}</AppText>}
                  </View>
                </Card>
              </Section>
            );
          })
        : null}
      {data ? <ListUrls /> : null}
      {data ? (
        <Section fold title="課程專屬網址">
          <AppText variant="callout" tone="muted">
            課程專屬網址：中心縮寫/主講人英文名-001。設定中心縮寫時會自動補上該中心的課程；舊課程可在這裡一次補齊。
          </AppText>
          <Button variant="secondary" label="為舊課程補上專屬網址" icon="link-outline" loading={busy} onPress={backfill} fullWidth />
          {msg ? <NoticeBox tone={msg.tone} text={msg.text} /> : null}
        </Section>
      ) : null}
    </Screen>
  );
}

/**
 * 清單卡網址（杜杜龍 2026-12-07：從教材卡「基本資料」移過來）：網域/系列縮寫/卡片名稱，依系列分組列出所有清單卡。
 * 點一張卡 → 打開與課程編輯「短網址」同一個面板（ShortLinkSheet，自動編號或自訂名稱、分享），不另做一份。
 */
function ListUrls() {
  const list = useApi<ListUrlItem[]>("/admin/list-urls");
  const [open, setOpen] = useState<CourseDetail | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const host = typeof location !== "undefined" ? location.host : "learn.hglobal1985.com";
  const groups = new Map<string, ListUrlItem[]>();
  for (const x of list.data ?? []) groups.set(x.series, [...(groups.get(x.series) ?? []), x]);
  const edit = async (id: string) => {
    if (loadingId) return;
    setLoadingId(id);
    try {
      setOpen(await api<CourseDetail>("GET", `/courses/${id}`));
    } catch (e) {
      flashText((e as Error).message);
    } finally {
      setLoadingId(null);
    }
  };
  return (
    <Section fold title="清單卡網址" action={<AppText variant="headline" tone="muted" accessibilityLabel={`共 ${list.data?.length ?? 0} 張`}>{`（${list.data?.length ?? 0}）`}</AppText>}>
      <AppText variant="callout" tone="muted">
        清單卡的網址＝網域/系列縮寫/卡片名稱（例：{host}/Beauty-Starry/1）。點一張卡就能改最末端（自動編號或自訂名稱）；系列縮寫在上面的「系列短網址」設定。舊網址永遠有效。
      </AppText>
      {list.error && !list.data ? <ErrorView compact message={list.error} onRetry={list.reload} /> : null}
      {list.loading && !list.data ? <LoadingView /> : null}
      {[...groups].map(([series, items]) => (
        <Card key={series || "-"} style={{ paddingVertical: 0 }}>
          <AppText variant="callout" style={{ fontWeight: "800", paddingTop: space.md }}>
            {series ? `系列：${series}` : "沒有系列（要先放進系列才有網址）"}
          </AppText>
          {items.map((x) => (
            <ListRow
              key={x.id}
              icon="link-outline"
              title={x.title}
              subtitle={x.seriesSlug && x.matUrl ? `${host}/${x.seriesSlug}/${x.matUrl}` : x.seriesSlug ? "還沒有卡片名稱（點一下設定）" : "這個系列還沒有短網址"}
              onPress={() => void edit(x.id)}
            />
          ))}
        </Card>
      ))}
      {list.data && !list.data.length ? <AppText variant="callout" tone="muted">目前沒有清單卡</AppText> : null}
      {open ? <ShortLinkSheet course={open} onClose={() => setOpen(null)} onSaved={(d) => (setOpen(d), list.reload())} /> : null}
    </Section>
  );
}
