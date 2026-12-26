/** 短網址：中心、分類、系列在網址第一段的名稱。改了以後，以前分享出去的照樣打得開。每一張卡自己的網址在編輯工作室改。 */
import { useState } from "react";
import { api, errorText, refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { Button, copyText, EditSheet, EmptyState, ErrorView, Field, flashText, fullUrl, List, ListRow, Pill, SegmentTabs, shareLink, SkeletonRows, Text } from "@kit/ui";
import type { CardPick, SlugRow } from "@shared/studio-api.ts";
import { norm } from "@shared/text.ts";
import { AdminScreen } from "../screen.tsx";

const SLUGS = "/studio/slugs";
type Tab = "center" | "cat" | "series" | "card";
export default function SlugsPage() {
  const { data, fail, reload } = useApi<{ items: SlugRow[] }>(SLUGS, { fresh: 0 });
  const [tab, setTab] = useStay<Tab>("tab", "center");
  const [q, setQ] = useStay("q", "");
  const [open, setOpen] = useState<SlugRow | null>(null);
  const of = (k: Tab) => (data?.items ?? []).filter((x) => x.kind === k);
  // 還沒有短網址的排前面，一看就知道要補哪幾個。
  const list = of(tab)
    .filter((x) => norm([x.name, x.slug, ...x.old].join(" ")).includes(norm(q)))
    .sort((a, b) => Number(!!a.slug) - Number(!!b.slug));
  return (
    <AdminScreen code="slugs" width="read" onRefresh={reload}>
      <SegmentTabs options={[{ key: "center", label: "中心", count: of("center").length }, { key: "cat", label: "分類", count: of("cat").length }, { key: "series", label: "系列", count: of("series").length }, { key: "card", label: "每一張卡" }]} value={tab} onChange={setTab} />
      <Field kind="search" value={q} onChange={setQ} placeholder={tab === "card" ? "課程名稱或網址" : "名稱或短網址"} />
      {tab === "card" ? (
        <Cards q={q} />
      ) : data ? (
        <List
          items={list}
          keyOf={(x) => `${x.kind}:${x.id}`}
          rowHeight={64}
          empty={<EmptyState compact icon="ph-link" title={q ? `找不到「${q}」` : "這裡還沒有資料"} />}
          render={(x) => (
            <ListRow
              line
              title={x.name}
              subtitle={x.slug ? `/${x.slug}` : "按這裡設定"}
              note={x.old.length ? `以前叫 ${x.old.map((o) => `/${o}`).join("、")}，也打得開` : undefined}
              right={x.slug ? undefined : <Pill label="還沒有短網址" tone="warning" />}
              onPress={() => setOpen(x)}
            />
          )}
        />
      ) : fail ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <SkeletonRows />
      )}
      {open ? <SlugSheet x={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
export function SlugSheet({ x, onClose }: { x: SlugRow; onClose: () => void }) {
  const [slug, setSlug] = useState(x.slug);
  const save = async () => {
    try {
      const r = await api<SlugRow>("PUT", `${SLUGS}/${x.kind}/${encodeURIComponent(x.id)}`, { slug: slug.trim() });
      void refresh(SLUGS, "/studio/series", "/find", "/series", "/centers");
      flashText(`網址改成 /${r.slug} 了`);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  const next = slug.trim();
  return (
    <EditSheet title={x.name} subtitle={x.kind === "center" ? "中心頁的短網址" : x.kind === "cat" ? "這個分類的短網址" : "系列頁的短網址"} dirty={next !== x.slug} why={next ? undefined : "短網址不可以空白"} onSave={save} onClose={onClose}>
      <Field label="短網址" value={slug} onChange={setSlug} max={30} autoFocus={!x.slug} placeholder="例如 U40" hint={`會變成 ${fullUrl(`/${next || "U40"}`).replace(/^https?:\/\//, "")}`} />
      {x.old.length ? <Text tone="muted">以前叫 {x.old.map((o) => `/${o}`).join("、")}，分享出去的還是打得開。</Text> : null}
      {x.slug ? (
        <>
          <Button fullWidth variant="secondary" icon="ph-copy" label="複製網址" onPress={() => void copyText(fullUrl(`/${x.slug}`))} />
          <Button fullWidth variant="secondary" icon="share-outline" label="分享" onPress={() => void shareLink({ title: x.name, url: `/${x.slug}` })} />
        </>
      ) : null}
    </EditSheet>
  );
}
/** 卡很多：直接搜尋，按了去編輯工作室改那一張。 */
function Cards({ q }: { q: string }) {
  const { data, fail, reload } = useApi<{ items: CardPick[] }>("/studio/cards", { fresh: 30 });
  if (!data) return fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />;
  const list = data.items.filter((x) => norm(`${x.title} ${x.path} ${x.series}`).includes(norm(q)));
  return (
    <List
      items={list}
      keyOf={(x) => x.id}
      rowHeight={64}
      header={<Text tone="muted">按一張卡，到編輯頁的「網址」改。系列設好短網址以後，裡面的卡會自動照順序編好。</Text>}
      empty={<EmptyState compact icon="ph-link" title={`找不到「${q}」`} />}
      render={(x) => <ListRow line title={x.title} subtitle={x.path} href={`/studio/${x.id}`} />}
    />
  );
}
