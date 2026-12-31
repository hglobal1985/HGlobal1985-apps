/** 寰宇明星的「全部」（/find?tab=people）：獎銜到「問 AI」門檻的上台者。標籤：可以問 AI、我訂閱的、同中心，再來是每一個獎銜（由高到低）。 */
import { useCallback, useEffect, useMemo } from "react";
import { useApi } from "@kit/data";
import { aiOrder } from "@shared/asks.ts";
import { HEAD_PAGE, type FindPerson } from "@shared/walk/find.ts";
import { reshuffle, useAiOrder } from "../ask/order.ts";
import { Gallery, type GalleryItem, type GalleryTag } from "./gallery.tsx";
import { useHeadName } from "./head-name.ts";

const ASK = "可以問 AI";
const MINE = "我訂閱的";
const NEAR = "同中心";
const itemOf = (p: FindPerson): GalleryItem => ({
  id: p.id,
  path: p.path,
  title: p.name,
  sub: p.titles.slice(0, 2).join("、") || p.center,
  pic: p.pic,
  who: { badge: p.badge, rank: p.rank, jobs: p.titles },
  mark: p.outside ? { label: "非寰宇" } : p.ask ? { label: p.pin ? "AI・已釘選" : "AI", icon: "sparkles", tone: "accent" } : undefined,
  tags: [...(p.ask ? [ASK] : []), ...(p.followed ? [MINE] : []), ...(p.near ? [NEAR] : []), ...(p.rank ? [p.rank] : [])],
  words: [p.center, ...p.titles].join(" "),
});
export default function PeoplePage() {
  const { data, fail, reload } = useApi<{ items: FindPerson[] }>("/find/people", { fresh: 120 });
  const name = useHeadName("people");
  const seed = useAiOrder();
  const all = data?.items;
  const items = useMemo(() => all?.map(itemOf), [all]);
  // 伺服器照獎銜由高到低排好了：第一次出現的順序就是標籤的順序。
  const tags = useMemo(() => {
    const n = new Map<string, number>([ASK, MINE, NEAR].map((k) => [k, 0]));
    for (const k of (items ?? []).flatMap((x) => x.tags)) n.set(k, (n.get(k) ?? 0) + 1);
    return [...n].flatMap(([key, count]): GalleryTag[] => (count ? [{ key, label: key, count }] : []));
  }, [items]);
  // 「可以問 AI」也是問 AI 的名單：和聊天「AI」那一類同一種排法，每次進來重新打散。
  useEffect(() => reshuffle(), []);
  const sortBy = useCallback(
    (tag: string, list: GalleryItem[]) => {
      if (tag !== ASK) return list;
      const at = new Map(list.map((x) => [x.id, x]));
      return aiOrder((all ?? []).filter((p) => at.has(p.id)), seed).map((p) => at.get(p.id)!);
    },
    [all, seed],
  );
  return <Gallery where="people" title={name} url={HEAD_PAGE.people} hint="找名字、傳統職業、中心、獎銜" items={items} tags={tags} ratio={1} fail={fail} reload={reload} sortBy={sortBy} empty={{ icon: "person-outline", title: "還沒有人物" }} />;
}
