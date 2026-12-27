/** 系列：找課頁上每一張系列卡。按一個進去改名稱、封面、清單長相、主辦單位、網址。順序在「課程卡的標記和順序」排。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, refresh, useApi } from "@kit/data";
import { Cover } from "@kit/content";
import { go, useStay } from "@kit/layers";
import { useLayout, useTheme } from "@kit/theme";
import { Button, Chips, EditSheet, EmptyState, ErrorView, Field, flashText, List, ListRow, SkeletonRows } from "@kit/ui";
import type { SeriesRow } from "@shared/studio-api.ts";
import { norm } from "@shared/text.ts";
import { SlugBox, useSlugWhy } from "../../studio/slug-box.tsx";
import { AdminScreen } from "../screen.tsx";
import { HEADS, LIST } from "./part.ts";

type Look = "all" | "one" | "bare" | "nourl";
const PASS: Record<Look, (x: SeriesRow) => boolean> = { all: () => true, one: (x) => x.count === 1, bare: (x) => !x.pic, nourl: (x) => !x.slug };

export default function SeriesList() {
  const { sz } = useTheme();
  const { large } = useLayout();
  const { data, fail, reload } = useApi<{ items: SeriesRow[] }>(LIST, { fresh: 0 });
  const [q, setQ] = useStay("q", "");
  const [look, setLook] = useStay<Look>("look", "all");
  const [add, setAdd] = useState(false);
  const all = data?.items ?? [];
  const list = all.filter((x) => PASS[look](x) && norm(`${x.title}${x.name}`).includes(norm(q)));
  const n = (k: Look) => all.filter(PASS[k]).length;
  return (
    <AdminScreen code="series" sub={data ? `一共 ${all.length} 個` : undefined} width="read" onRefresh={reload}>
      {!data ? (
        fail ? <ErrorView fail={fail} onRetry={reload} /> : <SkeletonRows picture />
      ) : (
        <>
          <Button fullWidth={!large} icon="add" label="新增系列" onPress={() => setAdd(true)} />
          <Field kind="search" value={q} onChange={setQ} placeholder="找系列" />
          <Chips
            scroll
            value={look}
            onChange={setLook}
            options={[{ key: "all", label: "全部" }, { key: "one", label: "只有一張卡", count: n("one"), off: !n("one") }, { key: "bare", label: "沒有封面", count: n("bare"), off: !n("bare") }, { key: "nourl", label: "沒有短網址", count: n("nourl"), off: !n("nourl") }]}
          />
          <List
            items={list}
            keyOf={(x) => x.id}
            rowHeight={76}
            empty={<EmptyState compact icon="ph-stack" title={q ? `沒有「${q}」` : "這一類沒有系列"} />}
            render={(x) => (
              <ListRow
                line
                title={x.title}
                subtitle={[`${x.count} 張卡`, HEADS[x.head], x.slug ? `/${x.slug}` : "沒有短網址"].join("・")}
                leading={
                  <View style={{ width: sz(84) }}>
                    <Cover pic={x.pic} title={x.title} w={84} radius={8} />
                  </View>
                }
                href={`/admin/series/${x.id}`}
              />
            )}
          />
        </>
      )}
      {add ? <AddSheet onClose={() => setAdd(false)} /> : null}
    </AdminScreen>
  );
}
/** 先取名字就好，其他的進去再填。 */
function AddSheet({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const why = useSlugWhy({ kind: "series", id: "", slug, was: "" });
  const save = async () => {
    try {
      const { id } = await api<{ id: string }>("POST", LIST, { name: name.trim(), slug: slug.trim() });
      void refresh(LIST, "/studio/options");
      flashText("系列建好了，接著放封面");
      go(`/admin/series/${id}`);
      return true;
    } catch (e) {
      flashText(errorText(e), "bad");
      return false;
    }
  };
  return (
    <EditSheet title="新增系列" subtitle="裡面有課程以後，才會出現在找課頁" dirty={!!name.trim()} why={why ? "網址名稱還不能用" : undefined} saveLabel="建立" onSave={save} onClose={onClose}>
      <Field label="系列名稱" value={name} onChange={setName} max={60} autoFocus placeholder="例如：U40 創業學院" />
      <Field label="英文網址名稱（可以之後再取）" value={slug} onChange={(v) => setSlug(v.trim().toLowerCase())} max={30} paste={false} placeholder="例如：u40" />
      <SlugBox kind="series" id="" slug={slug} was="" when="建立" />
    </EditSheet>
  );
}
