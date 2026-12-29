/**
 * 搜尋結果：左邊沒找到東西的那幾區變淡，右邊和平常點左邊看到的一模一樣，一區一區的封面，沒有標籤也沒有分類（杜杜龍 2026-12-28）。
 * 按那一區右上角的「全部」才有：只看一種、換一個詞、一列一列的完整清單、收藏。打字就跳，停下來再補「意思相近」和「影片裡講過的話」。沒權限的也列，寫原因。
 */
import { type ReactNode, type RefObject, useEffect, useImperativeHandle, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { type ApiState, useApi, useMore, withQuery } from "@kit/data";
import { Cover, lockText, TileLine } from "@kit/content";
import { useLayer } from "@kit/layers";
import { radius, shadow, useReducedMotion, useTheme } from "@kit/theme";
import { Avatar, Button, CardGrid, Chips, EmptyState, ErrorView, fromPic, Icon, Img, List, LoadingRow, Pane, Press, Section, SkeletonRows, Text } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import { clock } from "@shared/time.ts";
import { FOUND, type FoundKind, type SearchDeep, type SearchPage, type SearchZone } from "@shared/walk/search.ts";
import type { Tile } from "@shared/walk/tile.ts";
import { AddButton } from "../lists/add.tsx";
import { AllButton } from "./all-button.tsx";
import { softOf } from "./chapters.tsx";
import { HEAD_LOOK } from "./looks.ts";
import { SEED } from "./memory.ts";
import { useMenu } from "./menu-context.ts";
import { FIRST } from "./menu-shape.ts";
import { ZoneMark } from "./rail.tsx";
import { useSettled } from "./settled.ts";
import { Words } from "./tile.tsx";

/** 每一區先放幾排封面；按「全部」只看那一區。 */
const ROWS = 3;
const FEW_PHOTOS = 6;
const ORDER: FoundKind[] = ["person", "center", "series", "brand", "course", "lesson", "recipe", "file", "photo"];
/** 按了「全部」的那一區（people＝不在寰宇明星裡的人物）、裡面只看哪一種。 */
type Pick = { zone: HeadKey | null; kind: FoundKind | "all" };

export const searchUrl = (q: string): string => withQuery("/search", { q, seed: SEED, zones: 1 });
/** 先放幾格：還有沒列出來的，就停在整排的地方，不會留一個缺口。 */
const fill = (z: SearchZone, cols: number): number => {
  const n = Math.min(z.items.length, cols * ROWS);
  return z.total > n ? Math.max(cols, n - (n % cols)) : n;
};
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
  const [pick, setPick] = useState<Pick | null>(null);
  const { data, fail, loading, busy } = found;
  const exact = data?.how === "exact" ? data.groups.reduce((n, g) => n + g.total, 0) : 0;
  const settled = useSettled(q);
  const deep = useApi<SearchDeep>(settled && data && !busy ? withQuery("/search/deep", { q: settled, n: exact }) : null, { fresh: 900 });
  const [all, setAll] = useState("");
  const wide = useApi<SearchDeep>(settled && all === settled ? withQuery("/search/deep", { q: settled, all: 1 }) : null, { fresh: 900 });
  const zones = data?.zones ?? [];
  const others = data?.groups.find((g) => g.kind === "person");
  const zone = zones.find((z) => z.key === pick?.zone);
  // 換了要找的字，那一區沒有東西了：回到全部的樣子。
  const now = pick && (zone || (!pick.zone && others?.items.length)) ? pick : null;
  const kinds = ORDER.flatMap((k) => zone?.kinds?.find((x) => x.kind === k) ?? []);
  const kind = now && kinds.some((k) => k.kind === now.kind) ? now.kind : "all";
  const choose = (p: Pick | null) => {
    setPick(p);
    pane.current?.scrollTo({ y: 0, animated: false });
  };
  useLayer(!!now, () => choose(null), { inside: true });
  // 換了要找的字：從最上面看起。
  useEffect(() => pane.current?.scrollTo({ y: 0, animated: false }), [q]);

  const latest = useRef({ keys, zones, now });
  useEffect(() => {
    latest.current = { keys, zones, now };
  });
  useEffect(() => {
    const spot = (y: number): number | null => {
      const { keys: k, zones: list, now: p } = latest.current;
      if (p) return p.zone && k.includes(p.zone) ? k.indexOf(p.zone) : null;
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
      setPick(null);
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
    const had = new Set([...zones, ...data.groups].flatMap((g) => g.items.map((x) => x.path)));
    const near = (wide.data ?? deep.data)?.near.filter((x) => !had.has(x.path)) ?? [];
    const more = wide.data ? 0 : (deep.data?.more ?? 0);
    const lines = deep.data?.lines ?? [];
    const pages = deep.data?.pages ?? [];
    const none = data.how === "none" && !near.length && !lines.length && !pages.length;
    const people = data.person ? [data.person] : (others?.items ?? []);
    const few = people.slice(0, shape.cell.cols * ROWS);
    body = now ? (
      <>
        <Zone title={zone?.title ?? FOUND.person} head={zone?.key ?? "people"} onAll={() => choose(null)} open>
          <View style={{ gap: sp(8), paddingBottom: sp(8) }}>
            {kinds.length > 1 ? <Chips<FoundKind | "all"> scroll value={kind} onChange={(k) => choose({ ...now, kind: k })} options={[{ key: "all", label: "全部" }, ...kinds.map((k) => ({ key: k.kind, label: FOUND[k.kind], count: k.total }))]} /> : null}
            {data.terms.length ? (
              <ScrollView horizontal role="group" aria-label="換一個詞" showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, marginHorizontal: -shape.cell.pad, marginVertical: -sp(6) }} contentContainerStyle={{ gap: sp(8), paddingHorizontal: shape.cell.pad }}>
                {data.terms.slice(0, 3).map((t) => (
                  <Tag key={t} label={t} onPress={() => onWord(t)} />
                ))}
              </ScrollView>
            ) : null}
          </View>
          <All key={`${now.zone}:${kind}:${q}`} url={withQuery("/search/more", { q, zone: now.zone ?? undefined, kind: now.zone ? (kind === "all" ? undefined : kind) : "person", seed: SEED })} photos={now.zone === "albums" || kind === "photo"} />
        </Zone>
      </>
    ) : (
      <>
        <View onLayout={(e) => void (size.current.top = e.nativeEvent.layout.height)}>
          {data.how === "near" ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8), padding: shape.cell.pad }}>
              <Icon name="ph-info-fill" size={20} color={c.warning} />
              <Text variant="callout" tone="muted" style={{ flex: 1 }}>
                沒有完全符合「{data.q}」的，下面是最相近的。
              </Text>
            </View>
          ) : null}
          {none ? <EmptyState icon="search" title={`找不到「${data.q}」`} body="換一個短一點的詞，或用說的試試看。說錯字、打錯字都沒關係。" /> : null}
          {few.length ? (
            <Zone title={data.person ? "找到這位分享者" : FOUND.person} head="people" onAll={!data.person && (others?.total ?? 0) > few.length ? () => choose({ zone: null, kind: "all" }) : undefined}>
              <Cells items={few} />
            </Zone>
          ) : null}
        </View>
        {zones.map((z) => {
          const photos = z.items.length > 0 && z.items.every((t) => t.kind === "photo");
          return (
            <Zone key={z.key} title={z.title} head={z.key} onAll={() => choose({ zone: z.key, kind: "all" })} onSize={(h) => void size.current.zones.set(z.key, h)}>
              {photos ? <Photos items={z.items.slice(0, FEW_PHOTOS)} /> : <Cells items={z.items.slice(0, fill(z, shape.cell.cols))} />}
            </Zone>
          );
        })}
        <View style={{ gap: sp(14), padding: shape.cell.pad, paddingBottom: sp(28) }}>
          {lines.length ? (
            <Section title="影片裡講過這句話" icon="ph-chat-circle-text-fill" gap={2}>
              {lines.map((x) => (
                <Row key={`${x.tile.id}:${x.sec}`} plain tile={{ ...x.tile, seconds: 0 }} href={withTail(x.tile.path, `t=${Math.floor(x.sec)}`)} note={`${clock(x.sec)}　${x.text}`} />
              ))}
            </Section>
          ) : null}
          {pages.length ? (
            <Section title="檔案裡寫到這句話" icon="ph-file-text-fill" gap={2}>
              {pages.map((x) => (
                <Row key={`${x.file}:${x.page}`} plain tile={{ ...x.tile, seconds: 0 }} href={withTail(x.tile.path, `d=${encodeURIComponent(x.file)}&p=${x.page}`)} note={`《${x.name}》第 ${x.page} 頁　${x.text}`} />
              ))}
            </Section>
          ) : null}
          {near.length ? (
            <Section title="意思相近的" icon="ph-sparkle-fill" gap={2}>
              <Cells items={near} />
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
function Row({ tile: t, kind = false, plain, href, note }: { tile: Tile; kind?: boolean; /** 不放「收藏」。 */ plain?: boolean; href?: string; note?: string }) {
  const { sz } = useTheme();
  const { shape } = useMenu();
  const side = Math.min(sz(118), Math.max(80, (shape.pane - shape.cell.pad * 2) * 0.33));
  return <TileLine tile={t} kind={kind} side={side} href={href} note={note} action={!plain && ["course", "lesson", "series", "recipe"].includes(t.kind) ? <AddButton what={{ kind: t.kind, id: t.id }} title={t.title} /> : undefined} />;
}
/** 找到東西的一區：章名黏在上面，和平常的樣子一樣。open＝只看這一區、全部列出來。 */
function Zone({ title, head, onAll, onSize, open, children }: { title: string; head: HeadKey; onAll?: () => void; onSize?: (h: number) => void; open?: boolean; children: ReactNode }) {
  const { c, sz, sp, tint } = useTheme();
  const { shape } = useMenu();
  const { icon, tint: hue } = HEAD_LOOK[head];
  const ink = tint(hue);
  return (
    <View role="region" aria-label={title} onLayout={onSize && ((e) => onSize(e.nativeEvent.layout.height))}>
      <View style={[{ top: 0, zIndex: 2, minHeight: shape.head, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 10, paddingRight: 4, backgroundColor: softOf(c.background, ink) }, { position: "sticky" } as object]}>
        <Press onPress={onAll} disabled={!onAll} squeeze="row" label={open ? `${title}，收起` : `打開${title}`} style={{ flex: 1, minWidth: 0, minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8 }}>
          <ZoneMark icon={icon} ink={ink} size={Math.min(sz(28), 40)} />
          <Text variant="headline" role="heading" aria-level={2} style={{ flex: 1, color: ink }}>
            {title}
          </Text>
        </Press>
        {open ? (
          <Press onPress={onAll} label={`${title}，收起`} style={{ flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: 6 }}>
            <Text variant="callout" bold style={{ color: ink }}>
              收起
            </Text>
            <Icon name="chevron-up" size={15} color={ink} />
          </Press>
        ) : onAll ? (
          <AllButton name={title} ink={ink} onPress={onAll} />
        ) : null}
      </View>
      <View style={{ paddingHorizontal: shape.cell.pad, paddingTop: FIRST, paddingBottom: sp(12) }}>{children}</View>
    </View>
  );
}
/** 一格一格的封面，大小和平常那一區的一樣（menu-shape.ts 的 cell）。 */
function Cells({ items }: { items: readonly Tile[] }) {
  const { shape } = useMenu();
  const { cols, gap, down } = shape.cell;
  return (
    <View style={{ gap: down }}>
      {Array.from({ length: Math.ceil(items.length / cols) }, (_, r) => (
        <View key={r} style={{ flexDirection: "row", gap }}>
          {items.slice(r * cols, (r + 1) * cols).map((t) => (
            <Cell key={t.path} t={t} />
          ))}
        </View>
      ))}
    </View>
  );
}
function Cell({ t }: { t: Tile }) {
  const { c } = useTheme();
  const { shape } = useMenu();
  const { w, face } = shape.cell;
  const lock = lockText(t.gate);
  return (
    <Press squeeze="row" href={t.path} label={[t.title, t.sub, lock].filter(Boolean).join("，")} style={{ width: w }}>
      {t.kind === "person" ? (
        <View style={{ alignItems: "center" }}>
          <Avatar fixed name={t.title} src={t.pic?.src ?? null} size={face} />
        </View>
      ) : (
        <View style={{ borderRadius: radius.md, boxShadow: shadow.card }}>
          <Cover pic={t.pic} title={t.title} tint={t.tint} w={w} radius={radius.md} time={t.seconds ? clock(t.seconds) : ""} lock={lock} />
        </View>
      )}
      <Words t={{ ...t, kind: t.kind === "brand" ? "brand" : "lesson", logo: false, note: "" }} w={w} ink={c.text} sub={t.kind === "series" || t.kind === "center" || t.kind === "brand" ? "" : t.sub} />
    </Press>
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
/** 「全部」裡面「換一個詞」的一顆。 */
function Tag({ label, onPress }: { label: string; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  // 看起來小小一顆，按得到的範圍一樣有 48。
  return (
    <Press onPress={onPress} label={label} style={{ minHeight: Math.max(48, sz(46)), justifyContent: "center" }}>
      <View style={{ minHeight: sz(34), justifyContent: "center", paddingHorizontal: sp(13), borderRadius: 999, backgroundColor: c.accentSoft }}>
        <Text variant="callout" bold lines={1} style={{ color: c.accentText }}>
          {label}
        </Text>
      </View>
    </Press>
  );
}
