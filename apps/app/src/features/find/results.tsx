/** 搜尋結果：左邊沒找到東西的那幾區變淡，右邊照同樣的分區列；打字就跳，停下來再補「意思相近」和「影片裡講過的話」。沒權限的也列，寫原因。 */
import { type ReactNode, type RefObject, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { type ApiState, useApi, useMore, withQuery } from "@kit/data";
import { TileLine } from "@kit/content";
import { useReducedMotion, useTheme } from "@kit/theme";
import { Button, CardGrid, Chips, EmptyState, ErrorView, fromPic, Icon, Img, List, LoadingRow, Pane, Press, Section, SkeletonRows, Text } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import { clock } from "@shared/time.ts";
import { FOUND, type FoundKind, type SearchDeep, type SearchPage, type SearchZone } from "@shared/walk/search.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { AddButton } from "../lists/add.tsx";
import { AllButton } from "./all-button.tsx";
import { softOf } from "./chapters.tsx";
import { Tag } from "./hot.tsx";
import { HEAD_LOOK } from "./looks.ts";
import { SEED } from "./memory.ts";
import { useMenu } from "./menu-context.ts";
import { ZoneMark } from "./rail.tsx";
import { useSettled } from "./settled.ts";

/** 「全部」那一頁每一區先列幾筆；按「看全部」換到那一區。 */
const FEW = 4;
const FEW_PHOTOS = 6;
const ORDER: FoundKind[] = ["person", "center", "series", "brand", "course", "lesson", "recipe", "file", "photo"];
/** 只看一種（課程、教材…）或只看一區。 */
type Pick = "all" | FoundKind | `zone:${HeadKey}`;
const zoneOfPick = (p: Pick): HeadKey | null => (p.startsWith("zone:") ? (p.slice(5) as HeadKey) : null);

export const searchUrl = (q: string): string => withQuery("/search", { q, seed: SEED, zones: 1 });
/** 按左邊：捲到那一區。 */
export type ToZone = { go: (key: HeadKey) => void };
type Props = { q: string; found: ApiState<SearchPage>; /** 左邊由上到下是哪幾區。 */ keys: readonly HeadKey[]; onWord: (q: string) => void; to: RefObject<ToZone | null> };

export function Results({ q, found, keys, onWord, to }: Props) {
  const { c, sp } = useTheme();
  const { glide, shape } = useMenu();
  const calm = useReducedMotion();
  const pane = useRef<ScrollViewInstance>(null);
  /** 每一塊多高：左邊的標籤要知道捲到哪一區。 */
  const size = useRef({ top: 0, zones: new Map<HeadKey, number>() });
  const [pick, setPick] = useState<Pick>("all");
  const { data, fail, loading, busy } = found;
  const exact = data?.how === "exact" ? data.groups.reduce((n, g) => n + g.total, 0) : 0;
  const settled = useSettled(q);
  const deep = useApi<SearchDeep>(settled && data && !busy ? withQuery("/search/deep", { q: settled, n: exact }) : null, { fresh: 900 });
  const [all, setAll] = useState("");
  const wide = useApi<SearchDeep>(settled && all === settled ? withQuery("/search/deep", { q: settled, all: 1 }) : null, { fresh: 900 });
  const zones = data?.zones ?? [];
  const groups = ORDER.flatMap((k) => data?.groups.find((g) => g.kind === k) ?? []);
  const zone = zones.find((z) => z.key === zoneOfPick(pick));
  const now: Pick = zone || groups.some((g) => g.kind === pick) ? pick : "all";
  const choose = (p: Pick) => {
    setPick(p);
    pane.current?.scrollTo({ y: 0, animated: false });
  };
  // 換了要找的字：從最上面看起。
  useEffect(() => pane.current?.scrollTo({ y: 0, animated: false }), [q]);

  const latest = useRef({ keys, zones, now });
  useEffect(() => {
    latest.current = { keys, zones, now };
  });
  useEffect(() => {
    const spot = (y: number): number | null => {
      const { keys: k, zones: list, now: p } = latest.current;
      const only = zoneOfPick(p);
      if (only) return k.includes(only) ? k.indexOf(only) : null;
      if (p !== "all") return null;
      let top = size.current.top;
      let at: number | null = null;
      for (const z of list) {
        if (y < top - 60) break;
        const i = k.indexOf(z.key);
        if (i >= 0) at = i;
        top += size.current.zones.get(z.key) ?? 0;
      }
      return at;
    };
    glide.follow({ box: pane.current, spot });
  }, [glide]);
  useImperativeHandle(to, () => ({
    go(key) {
      setPick("all");
      let top = size.current.top;
      for (const z of latest.current.zones) {
        if (z.key === key) return pane.current?.scrollTo({ y: top, animated: !calm });
        top += size.current.zones.get(z.key) ?? 0;
      }
    },
  }), [calm]);

  let body: ReactNode;
  if (loading) body = <SkeletonRows count={6} />;
  else if (!data) body = <ErrorView fail={fail} />;
  else {
    const person = data.groups.find((g) => g.kind === "person");
    const had = new Set([...zones, ...data.groups].flatMap((g) => g.items.map((x) => x.path)));
    const near = (wide.data ?? deep.data)?.near.filter((x) => !had.has(x.path)) ?? [];
    const more = wide.data ? 0 : (deep.data?.more ?? 0);
    const lines = deep.data?.lines ?? [];
    const pages = deep.data?.pages ?? [];
    body = (
      <>
        <View onLayout={(e) => void (size.current.top = e.nativeEvent.layout.height)} style={{ gap: sp(12), padding: shape.cell.pad }}>
          {data.terms.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -shape.cell.pad, marginVertical: -sp(6) }} contentContainerStyle={{ gap: sp(8), paddingHorizontal: shape.cell.pad }}>
              {data.terms.slice(0, 3).map((t) => (
                <Tag key={t} label={t} onPress={() => onWord(t)} />
              ))}
            </ScrollView>
          ) : null}
          {groups.length > 1 ? <Chips<Pick> scroll value={zone ? null : now} onChange={choose} options={[{ key: "all", label: "全部" }, ...groups.map((g) => ({ key: g.kind, label: FOUND[g.kind], count: g.total }))]} /> : null}
          {data.how === "near" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
              <Icon name="ph-info-fill" size={20} color={c.warning} />
              <Text variant="callout" tone="muted" style={{ flex: 1 }}>
                沒有完全符合「{data.q}」的，下面是最相近的。
              </Text>
            </View>
          ) : null}
          {data.how === "none" && !near.length && !lines.length && !pages.length ? <EmptyState icon="search" title={`找不到「${data.q}」`} body="換一個短一點的詞，或用說的試試看。說錯字、打錯字都沒關係。" /> : null}
          {now === "all" && data.person ? (
            <Section title="找到這位分享者" icon="person" look="plain" gap={2}>
              <Row tile={data.person} />
            </Section>
          ) : now === "all" && person?.items.length ? (
            <Section title={FOUND.person} icon="person" count={person.total} look="plain" gap={2} onMore={person.total > FEW ? () => choose("person") : undefined}>
              {person.items.slice(0, FEW).map((t) => (
                <Row key={t.id} tile={t} />
              ))}
            </Section>
          ) : null}
        </View>
        {now === "all" ? (
          zones.map((z) => <Zone key={z.key} zone={z} onAll={() => choose(`zone:${z.key}`)} onSize={(h) => void size.current.zones.set(z.key, h)} />)
        ) : zone ? (
          <Zone zone={zone} onAll={() => choose("all")} open>
            <All key={`${now}:${q}`} url={withQuery("/search/more", { q, zone: zone.key, seed: SEED })} photos={zone.key === "albums"} />
          </Zone>
        ) : (
          <View style={{ paddingHorizontal: shape.cell.pad }}>
            <All key={`${now}:${q}`} url={withQuery("/search/more", { q, kind: now, seed: SEED })} photos={now === "photo"} />
          </View>
        )}
        <View style={{ gap: sp(14), padding: shape.cell.pad, paddingBottom: sp(28) }}>
          {now === "all" && lines.length ? (
            <Section title="影片裡講過這句話" icon="ph-chat-circle-text-fill" gap={2}>
              {lines.map((x) => (
                <Row key={`${x.tile.id}:${x.sec}`} plain tile={{ ...x.tile, seconds: 0 }} href={withTail(x.tile.path, `t=${Math.floor(x.sec)}`)} note={`${clock(x.sec)}　${x.text}`} />
              ))}
            </Section>
          ) : null}
          {now === "all" && pages.length ? (
            <Section title="檔案裡寫到這句話" icon="ph-file-text-fill" gap={2}>
              {pages.map((x) => (
                <Row key={`${x.file}:${x.page}`} plain tile={{ ...x.tile, seconds: 0 }} href={withTail(x.tile.path, `d=${encodeURIComponent(x.file)}&p=${x.page}`)} note={`《${x.name}》第 ${x.page} 頁　${x.text}`} />
              ))}
            </Section>
          ) : null}
          {now === "all" && near.length ? (
            <Section title="意思相近的" icon="ph-sparkle-fill" gap={2}>
              {near.map((t) => (
                <Row key={t.path} tile={t} kind />
              ))}
              {more ? <Button fullWidth variant="secondary" loading={wide.loading} label={`再看 ${more} 筆`} onPress={() => setAll(settled)} /> : null}
            </Section>
          ) : null}
          {deep.loading ? <LoadingRow /> : null}
        </View>
      </>
    );
  }
  return (
    <View {...({ dataSet: { in: "fade" } } as object)} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 4, backgroundColor: c.background }}>
      <Pane scrollRef={pane}>
        <View style={{ opacity: busy ? 0.6 : 1, padding: loading || !data ? shape.cell.pad : 0 }}>{body}</View>
      </Pane>
    </View>
  );
}
const withTail = (path: string, tail: string): string => `${path}${path.includes("?") ? "&" : "?"}${tail}`;

/** 一列。這一欄比較窄：封面小一點，字才不會一行只剩幾個。 */
function Row({ tile: t, kind = false, plain, href, note }: { tile: Tile; kind?: boolean; /** 不放「加入清單」。 */ plain?: boolean; href?: string; note?: string }) {
  const { sz } = useTheme();
  const { shape } = useMenu();
  const side = Math.min(sz(118), Math.max(80, (shape.pane - shape.cell.pad * 2) * 0.33));
  return <TileLine tile={t} kind={kind} side={side} href={href} note={note} action={!plain && ["course", "lesson", "series", "recipe"].includes(t.kind) ? <AddButton what={{ kind: t.kind, id: t.id }} title={t.title} /> : undefined} />;
}
/** 找到東西的一區：章名黏在上面，和平常的樣子一樣。open＝只看這一區、全部列出來。 */
function Zone({ zone: z, onAll, onSize, open, children }: { zone: SearchZone; onAll: () => void; onSize?: (h: number) => void; open?: boolean; children?: ReactNode }) {
  const { c, sz, sp, tint } = useTheme();
  const { shape } = useMenu();
  const { icon, tint: hue } = HEAD_LOOK[z.key];
  const ink = tint(hue);
  const photos = z.items.length > 0 && z.items.every((t) => t.kind === "photo");
  const few = z.items.slice(0, photos ? FEW_PHOTOS : FEW);
  return (
    <View role="region" aria-label={z.title} onLayout={onSize && ((e) => onSize(e.nativeEvent.layout.height))}>
      <View style={[{ top: 0, zIndex: 2, minHeight: shape.head, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 4, backgroundColor: softOf(c.background, ink) }, { position: "sticky" } as object]}>
        <ZoneMark icon={icon} ink={ink} size={Math.min(sz(28), 40)} />
        <Text variant="headline" role="heading" aria-level={2} style={{ flex: 1, color: ink }}>
          {z.title}
        </Text>
        {open ? (
          <Press onPress={onAll} label={`${z.title}，收起`} style={{ flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: 6 }}>
            <Text variant="callout" bold style={{ color: ink }}>
              收起
            </Text>
            <Icon name="chevron-up" size={15} color={ink} />
          </Press>
        ) : z.total > few.length ? (
          <AllButton name={z.title} ink={ink} onPress={onAll} />
        ) : null}
      </View>
      <View style={{ paddingHorizontal: shape.cell.pad, paddingTop: 4, paddingBottom: sp(12) }}>{children ?? (photos ? <Photos items={few} /> : few.map((t) => <Row key={`${t.kind}:${t.id}`} tile={t} kind />))}</View>
    </View>
  );
}
/** 只看一種、一區：捲到底自動再拿。 */
function All({ url, photos }: { url: string; photos: boolean }) {
  const { items, loading, fail, more, loadingMore } = useMore<Tile>(url, { fresh: 900 });
  if (loading) return <SkeletonRows count={6} />;
  if (fail && !items.length) return <ErrorView fail={fail} />;
  if (photos) return <List items={items} keyOf={(t) => t.id} columns={3} gap={6} rowHeight={130} more={more} render={(t) => <Photo t={t} />} />;
  return (
    <>
      <List items={items} keyOf={(t) => `${t.kind}:${t.id}`} rowHeight={82} more={more} render={(t) => <Row tile={t} />} />
      {loadingMore ? <LoadingRow /> : null}
    </>
  );
}
const Photos = ({ items }: { items: Tile[] }) => (
  <CardGrid min={76} gap={6}>
    {items.map((t) => (
      <Photo key={t.id} t={t} />
    ))}
  </CardGrid>
);
const Photo = ({ t }: { t: Tile }) => (
  <Press href={t.path} squeeze="row" label={t.title}>
    <Img {...fromPic(t.pic)} w={130} ratio={3 / 4} radius={8} />
  </Press>
);
