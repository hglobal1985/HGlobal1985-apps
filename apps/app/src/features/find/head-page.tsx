/** 課程、安麗資源、品牌、教育中心的「全部」（/find?by=head&value=）。標籤：課程用系列、品牌用分類、教育中心用地區。 */
import { useMemo } from "react";
import { useApi, withQuery } from "@kit/data";
import type { HeadKey } from "@shared/gate.ts";
import { pickHref, type PickPage, type WallTile } from "@shared/walk/find.ts";
import { Gallery, type GalleryItem } from "./gallery.tsx";
import { useHeadName } from "./head-name.ts";

const HINT: Partial<Record<HeadKey, string>> = { courses: "找課程、系列、主辦單位", amway: "找安麗資源", brands: "找品牌", centers: "找教育中心" };
const itemOf = (t: WallTile): GalleryItem => ({ id: `${t.kind}:${t.id}`, path: t.path, title: t.title, sub: [t.on?.replaceAll("-", "/"), t.note].filter(Boolean).join("・"), pic: t.pic, logo: t.logo, tint: t.tint, gate: t.gate, mark: t.mine ? { label: "我的中心", tone: "solid" } : undefined, tags: t.tags, words: t.words });

export default function HeadPage({ head }: { head: HeadKey }) {
  const name = useHeadName(head);
  const { data, fail, reload } = useApi<PickPage>(withQuery("/find/pick", { kind: "head", value: head }), { fresh: 120 });
  const items = useMemo(() => data?.wall?.tiles.map(itemOf), [data]);
  return (
    <Gallery
      where={head}
      title={data?.label || name}
      url={data?.path ?? pickHref("head", head)}
      hint={HINT[head] ?? "找名稱"}
      items={items}
      tags={(data?.wall?.tags ?? []).map((t) => ({ key: t, label: t }))}
      first={head === "centers" ? "rows" : "grid"}
      fail={fail}
      reload={reload}
      empty={{ icon: "folder-open-outline", title: "這裡還沒有內容" }}
    />
  );
}
