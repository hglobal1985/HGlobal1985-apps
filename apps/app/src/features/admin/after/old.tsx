/** 「舊版封存」：舊網站每一頁的樣子、有哪些功能。想把某一項加回來時，從這裡找。 */
import { useState } from "react";
import { useApi } from "@kit/data";
import { Button, Card, Chips, EmptyState, ErrorView, Field, lazyPart, ListRow, SkeletonRows, Text } from "@kit/ui";
import { findOld, OLD_WHO, type OldPage, type OldSite, type OldWho } from "@shared/after.ts";
import { AdminScreen } from "../screen.tsx";
import { AFTER, OLD_SITE } from "./part.ts";

const OldSheet = lazyPart(() => import("./old-sheet.tsx"));
const SHOW = 40;
type Who = OldWho | "all";
const WHO: { key: Who; label: string }[] = [{ key: "all", label: "全部" }, ...Object.entries(OLD_WHO).map(([key, label]) => ({ key: key as OldWho, label }))];

export default function OldPages() {
  const { data, fail, reload } = useApi<OldSite>(OLD_SITE);
  const [text, setText] = useState("");
  const [who, setWho] = useState<Who>("all");
  const [all, setAll] = useState(false);
  const [open, setOpen] = useState<OldPage | null>(null);
  const list = findOld(data?.pages ?? [], text, who === "all" ? undefined : who);
  const shown = all || text ? list : list.slice(0, SHOW);
  return (
    <AdminScreen code="after" title="舊版封存" sub={data?.pages.length ? `舊網站 ${data.pages.length} 頁的樣子` : undefined} up={AFTER} width="read">
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows />
      ) : !data.pages.length ? (
        <EmptyState icon="ph-clock-counter-clockwise" title="舊網站的畫面還沒放上來" body="上線那天會一起放好。" />
      ) : (
        <>
          <Field kind="search" label="找舊網站的功能" value={text} onChange={setText} placeholder="例如：課表、儲存櫃、徽章" />
          <Chips scroll options={WHO} value={who} onChange={setWho} />
          <Card gap={0}>
            {shown.map((p, i) => (
              <ListRow key={p.url + p.name} dense line={i < shown.length - 1} title={p.name} subtitle={p.url} onPress={() => setOpen(p)} />
            ))}
            {list.length ? null : <Text tone="muted">{`找不到「${text}」，換一個字試試。`}</Text>}
            {shown.length < list.length ? <Button variant="ghost" fullWidth label={`看全部 ${list.length} 頁`} onPress={() => setAll(true)} /> : null}
          </Card>
          <Text variant="caption" tone="muted">
            這些畫面是用假的資料拍的。舊的程式和舊的資料庫也都整份留著，只能看、不會改到。
          </Text>
        </>
      )}
      {open ? <OldSheet p={open} onClose={() => setOpen(null)} /> : null}
    </AdminScreen>
  );
}
