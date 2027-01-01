/** 區塊的設定：名稱、分類、品牌、封面、內容來自別張卡、刪除（先說清楚裡面的教材會怎樣）。 */
import { useMemo, useState } from "react";
import { View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { AutoFold, BottomSheet, Button, Field, lazyPart, SheetRow, SheetScroll, SkeletonRows, SwitchRow, Text, useSheetDismiss } from "@kit/ui";
import type { CardPick } from "@shared/studio-api.ts";
import { FULL, groupsOf, LIMITS } from "@shared/studio.ts";
import { norm } from "@shared/text.ts";
import { blockName, removeBlock, stepBlock } from "./actions.ts";
import { ArtField } from "./art.tsx";
import { useDesk, useDoc } from "./desk.ts";
import { Many } from "./many.tsx";
import { Group, Hint, useOptions } from "./parts.tsx";
import { picOf } from "./pics.ts";

const BlockPhotos = lazyPart(() => import("../albums/block-photos"));
export function BlockForm({ id }: { id: string }) {
  const desk = useDesk();
  const { sp } = useTheme();
  const b = useDoc((d) => d.blocks[id]);
  const order = useDoc((d) => d.order);
  const theme = useDoc((d) => d.course.series);
  const can = useDoc((d) => d.course.blockPhotos);
  const options = useOptions();
  const { linked, usedBy } = desk.course.use();
  const bad = desk.problems.use((l) => l.find((p) => p.path === `b:${id}.link`)?.text);
  const [pick, setPick] = useState(false);
  const [photos, setPhotos] = useState(false);
  if (!b) return null;
  const n = groupsOf(order).find((g) => g.block === id)?.lessons.length ?? 0;
  const from = b.link ? linked[b.link] : undefined;
  const noPhotos = b.link ? "內容來自別張卡，照片請到那張卡放" : can ? undefined : "這張卡沒有開放（超級管理員在「外觀」打開「區塊可以放照片」）";
  return (
    <AutoFold gap={sp(16)}>
      <Field label="區塊名稱" value={b.title} onChange={(title) => desk.block(id, { title })} max={LIMITS.title} placeholder="例如：第一天、產品示範（可以空白）" autoFocus={!b.title && !n} />
      {theme ? <SwitchRow label="出現在系列清單" sub="從系列頁可以直接點進這個區塊" value={b.inSheet} onChange={(inSheet) => desk.block(id, { inSheet })} /> : null}
      <Group title="分類和品牌" say={[...b.cats, ...b.brands.map((k) => options?.brands.find((x) => x.id === k)?.name ?? "")].filter(Boolean).join("、") || "還沒選"}>
        <Many title="分類" free picked={b.cats.map((k) => ({ key: k, label: k }))} options={(options?.cats ?? []).map((k) => ({ key: k, label: k }))} onChange={(l) => desk.block(id, { cats: l.map((o) => o.key) })} />
        <Many title="品牌" picked={b.brands.map((k) => ({ key: k, label: options?.brands.find((x) => x.id === k)?.name ?? "…" }))} options={(options?.brands ?? []).map((x) => ({ key: x.id, label: x.name }))} onChange={(l) => desk.block(id, { brands: l.map((o) => o.key) })} />
      </Group>
      <Group title="區塊的海報和封面" say={b.cover || b.poster ? "已經放了" : "還沒有放"}>
        <ArtField id={desk.id} place="cover" art={{ edm: b.poster, cover: b.cover, posters: [], rect: null, viewY: 0 }} now={b.cover ? { src: picOf(b.cover) } : null} name={b.title} none="沒有封面時，網站上直接列出教材。" onChange={(make) => desk.set((d) => {
          const old = d.blocks[id];
          if (!old) return d;
          const a = make({ edm: old.poster, cover: old.cover, posters: [], rect: null, viewY: 0 });
          return { ...d, blocks: { ...d.blocks, [id]: { ...old, poster: a.edm, cover: a.cover } } };
        })} />
      </Group>
      <SheetRow icon="ph-images-bold" title="活動照片和短片" subtitle={noPhotos ? undefined : "放了就會出現在課程頁，不用等發布"} chevron disabled={!!noPhotos} why={noPhotos} onPress={() => setPhotos(true)} />
      <Group title="內容來自別張卡" hint={bad} bad={!!bad}>
        {b.link ? (
          <>
            <SheetRow icon="ph-link-bold" title={from ? `《${from.course.title}》的「${from.title || "沒有名稱的區塊"}」` : "已經選好，發布後會帶出內容"} subtitle={from ? `${from.lessons.length} 筆；那邊改了，這裡會跟著變` : undefined} chevron onPress={() => setPick(true)} />
            <SheetRow icon="ph-link-break-bold" title="不要連了，改成自己放教材" onPress={() => desk.block(id, { link: null })} />
          </>
        ) : (
          <SheetRow icon="ph-link-bold" title="連到別張卡的區塊" subtitle="內容只有一份，兩邊一起看得到" why={n ? "這個區塊已經有自己的教材，要先移走才能連" : undefined} onPress={() => setPick(true)} />
        )}
      </Group>
      {usedBy[id]?.length ? <Hint>{usedBy[id].map((x) => `《${x.title}》`).join("、")}連著這個區塊：這裡改了，那邊也會變。</Hint> : null}
      <Group title="移動和刪除">
        <View>
          {b.link ? null : <SheetRow icon="ph-swap-bold" title="移動教材到這裡" subtitle="從這張卡的其他區塊挑" onPress={() => desk.gather.set(id)} />}
          <SheetRow icon="ph-arrow-up-bold" title="整個區塊往上移" onPress={() => stepBlock(desk, id, -1)} />
          <SheetRow icon="ph-arrow-down-bold" title="整個區塊往下移" onPress={() => stepBlock(desk, id, 1)} />
          <SheetRow icon="ph-trash-bold" title="刪除區塊" danger onPress={() => (n ? desk.dropping.set(id) : removeBlock(desk, id, null))} />
        </View>
      </Group>
      {photos ? <BlockPhotos id={id} title={b.title} onClose={() => setPhotos(false)} /> : null}
      {pick ? (
        <BottomSheet title="連到哪一個區塊" tall scroll={false} onClose={() => setPick(false)}>
          <CardBlocks path="/studio/cards?for=link" skip={desk.id} linkable onPick={(_, block) => desk.block(id, { link: block })} />
        </BottomSheet>
      ) : null}
    </AutoFold>
  );
}

/** 刪區塊之前：裡面的教材要先移走，還是一起刪。 */
export function DropBlock() {
  const desk = useDesk();
  const id = desk.dropping.use();
  if (!id) return null;
  const n = groupsOf(desk.doc.order).find((g) => g.block === id)?.lessons.length ?? 0;
  return (
    <BottomSheet title={`刪除「${blockName(desk.doc, id)}」`} subtitle={`裡面有 ${n} 筆教材，要怎麼處理？`} closeLabel="取消" onClose={() => desk.dropping.set(null)}>
      <Choices id={id} n={n} />
    </BottomSheet>
  );
}
function Choices({ id, n }: { id: string; n: number }) {
  const desk = useDesk();
  const close = useSheetDismiss();
  const to = groupsOf(desk.doc.order).filter((g) => g.block && g.block !== id && g.block !== FULL && !desk.doc.blocks[g.block]?.link);
  return (
    <View>
      {to.map((g) => (
        <SheetRow key={g.block} icon="ph-arrow-square-out-bold" title={`先移到「${blockName(desk.doc, g.block)}」`} subtitle="接在最後面，再刪掉這個區塊" onPress={() => close(() => removeBlock(desk, id, g.block))} />
      ))}
      <SheetRow icon="ph-list-bullets-bold" title="教材留著，不放在任何區塊" subtitle="排在這張卡的最上面" onPress={() => close(() => removeBlock(desk, id, ""))} />
      <SheetRow icon="ph-trash-bold" danger title={`連同裡面的 ${n} 筆一起刪`} subtitle="按「發布」之後網站才會變；發布後五秒內也可以復原" onPress={() => close(() => removeBlock(desk, id, null))} />
    </View>
  );
}

/** 挑一張卡、再挑它的一個區塊。連區塊、把教材搬到別張卡共用。 */
export function CardBlocks({ path, skip, linkable, onPick }: { path: string; skip: string; /** 只能選真的有內容的區塊（連過來的不行）。 */ linkable?: boolean; onPick: (card: CardPick, block: string) => void }) {
  const { sp } = useTheme();
  const close = useSheetDismiss();
  const { data, loading } = useApi<{ items: CardPick[] }>(path, { fresh: 60 });
  const [q, setQ] = useState("");
  const [card, setCard] = useState<CardPick | null>(null);
  const word = norm(q);
  const list = useMemo(() => (data?.items ?? []).filter((x) => x.id !== skip && (!word || norm(`${x.title}${x.series}`).includes(word))), [data, word, skip]);
  if (card) {
    const blocks = card.blocks.filter((b) => !linkable || !b.linked);
    return (
      <View style={{ gap: sp(8) }}>
        <Text bold>《{card.title}》的哪一個區塊</Text>
        <SheetScroll>
          {linkable ? null : <SheetRow icon="ph-list-bullets-bold" title="不放在區塊裡" onPress={() => close(() => onPick(card, ""))} />}
          {blocks.map((b) => (
            <SheetRow key={b.id} title={b.title || "沒有名稱的區塊"} count={b.count} why={b.linked ? "這個區塊的內容來自別張卡，不能放教材" : undefined} onPress={() => close(() => onPick(card, b.id))} />
          ))}
          {linkable && !blocks.length ? <Hint>這張卡沒有區塊可以連</Hint> : null}
        </SheetScroll>
        <Button variant="secondary" label="換一張卡" onPress={() => setCard(null)} />
      </View>
    );
  }
  return (
    <View style={{ gap: sp(8) }}>
      <Field kind="search" value={q} onChange={setQ} placeholder="找課程或清單" />
      <SheetScroll>
        {loading ? <SkeletonRows /> : null}
        {list.slice(0, 80).map((x) => (
          <SheetRow key={x.id} title={x.title} subtitle={[x.series, x.starts?.replace(/-/g, "/")].filter(Boolean).join("・")} count={x.blocks.length || null} chevron onPress={() => setCard(x)} />
        ))}
        {list.length > 80 ? <Hint>還有 {list.length - 80} 張，打名稱就會出現</Hint> : !list.length && data ? <Hint>找不到，換個字試試</Hint> : null}
      </SheetScroll>
    </View>
  );
}
