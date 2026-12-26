/** 中心頁的資料：每個中心的名字、地址、停車、照片、短網址，還缺什麼排在最前面，按一個就在這裡改完。 */
import { useState } from "react";
import { View } from "react-native";
import { refresh, useApi } from "@kit/data";
import { useStay } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, EmptyState, ErrorView, Field, fromPic, Img, lazyPart, List, ListRow, Pill, SheetRow, SkeletonRows } from "@kit/ui";
import { isSuper } from "@shared/member.ts";
import { norm } from "@shared/text.ts";
import type { CenterFacts, CenterPage } from "@shared/walk/center.ts";
import { SendingBar } from "@/features/albums/sending.tsx";
import { addPhotos, photosUrl } from "@/features/centers/upload.ts";
import { AdminScreen } from "../screen.tsx";
import { SlugSheet } from "../slugs";

const EditPlace = lazyPart(() => import("@/features/centers/edit-place"));
const FACTS = "/admin/centers";
/** 還缺什麼。 */
const lacks = (x: CenterFacts): string[] => [x.address ? "" : "沒有地址", x.photos ? "" : "沒有照片", x.slug ? "" : "沒有短網址"].filter(Boolean);

export default function CentersPage() {
  const { sp } = useTheme();
  const { data, fail, reload } = useApi<{ items: CenterFacts[] }>(FACTS, { fresh: 0 });
  const [q, setQ] = useStay("q", "");
  const [open, setOpen] = useState("");
  const list = (data?.items ?? []).filter((x) => norm([x.name, x.unitName, x.address, x.slug].join(" ")).includes(norm(q))).sort((a, b) => lacks(b).length - lacks(a).length);
  const now = data?.items.find((x) => x.id === open);
  return (
    <AdminScreen code="centers" width="read" onRefresh={reload}>
      <Field kind="search" value={q} onChange={setQ} placeholder="中心名稱、地址、短網址" />
      {data ? (
        <List
          items={list}
          keyOf={(x) => x.id}
          rowHeight={84}
          empty={<EmptyState compact icon="ph-map-pin" title={q ? `找不到「${q}」` : "還沒有中心"} />}
          render={(x) => (
            <ListRow
              line
              leading={<Img {...(x.pic ? fromPic(x.pic) : { src: null })} w={80} ratio={16 / 9} radius={8} style={{ width: sp(84) }} />}
              title={x.name}
              subtitle={x.address || undefined}
              note={[x.photos ? `${x.photos} 張照片` : "", x.parking ? `${x.parking} 個停車場` : "", x.slug ? `/${x.slug}` : ""].filter(Boolean).join("・") || undefined}
              right={lacks(x).length ? <Lack list={lacks(x)} /> : undefined}
              onPress={() => setOpen(x.id)}
            />
          )}
        />
      ) : fail ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <SkeletonRows picture />
      )}
      {now ? <One x={now} onClose={() => setOpen("")} /> : null}
    </AdminScreen>
  );
}
function Lack({ list }: { list: readonly string[] }) {
  return (
    <View style={{ alignItems: "flex-end", gap: 4 }}>
      {list.map((t) => (
        <Pill key={t} label={t} tone="warning" />
      ))}
    </View>
  );
}

/** 一個中心：要改哪一樣就按哪一樣。 */
function One({ x, onClose }: { x: CenterFacts; onClose: () => void }) {
  const { sp } = useTheme();
  const { viewer } = useSession();
  const url = `/centers/${x.id}`;
  const { data: d } = useApi<CenterPage>(url);
  const [edit, setEdit] = useState<"place" | "slug" | null>(null);
  const boss = isSuper(viewer);
  const again = () => {
    setEdit(null);
    void refresh(FACTS);
  };
  const wait = d ? undefined : "讀取中";
  return (
    <BottomSheet title={x.name} subtitle={x.name === x.unitName ? undefined : `會員中心登記的名字：${x.unitName}`} onClose={onClose}>
      <SheetRow icon="ph-map-pin" title="名字、地址、停車" subtitle={x.address || "還沒有地址"} chevron disabled={!!wait} why={wait} onPress={() => setEdit("place")} />
      <SheetRow icon="ph-images-bold" title="加照片或短片" subtitle={x.photos ? `現在有 ${x.photos} 張，第一張是封面` : "還沒有照片"} disabled={!!wait} why={wait} onPress={() => void addPhotos(url, "cover", d?.clip).then(() => refresh(FACTS))} />
      <View style={{ paddingVertical: sp(4) }}>
        <SendingBar to={photosUrl(url, "cover")} />
      </View>
      <SheetRow icon="ph-link-bold" title="短網址" subtitle={x.slug ? `/${x.slug}` : "還沒有短網址"} chevron disabled={!boss} why={boss ? undefined : "只有超級管理員可以改"} onPress={() => setEdit("slug")} />
      <SheetRow icon="ph-arrow-square-out-bold" title="打開中心頁" subtitle="照片的順序、海報、課表在那裡改" chevron href={x.path} />
      {edit === "place" && d ? <EditPlace d={d} url={url} onClose={again} /> : null}
      {edit === "slug" ? <SlugSheet x={{ kind: "center", id: x.id, name: x.name, slug: x.slug, old: [] }} onClose={again} /> : null}
    </BottomSheet>
  );
}
