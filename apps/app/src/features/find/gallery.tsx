/**
 * 找課每一區「全部」的那一頁：全站只有這一份（杜杜龍 2026-12-30：全部統一成和食譜頁一樣）。
 * 由上到下：搜尋、標籤、縮圖或列表（縮圖可以放大縮小）、一格一格。預設縮圖，只有教育中心預設列表；每個人上次選的會記住。
 * 每一區只要把自己的東西換成 GalleryItem；檔案下載和 LINE頻道的格子有自己的樣子，只用上面那一條（LookBar）。
 */
import { type ReactNode, useDeferredValue, useMemo } from "react";
import { View } from "react-native";
import { Cover, lockText } from "@kit/content";
import type { RequestError } from "@kit/data";
import { useStay } from "@kit/layers";
import { useRoom, useTheme } from "@kit/theme";
import { BY_WORD, byWord, Chips, EmptyState, ErrorView, Field, IconButton, type IconName, List, Pill, type PillTone, Press, Screen, type ScreenProps, SegmentTabs, SkeletonRows, Text } from "@kit/ui";
import type { Pic } from "@shared/content.ts";
import type { GateResult } from "@shared/gate.ts";
import { wordsOf } from "@shared/text.ts";
import type { StarSays } from "@shared/walk/find.ts";
import { ShareButton } from "../share/share-button.tsx";
import { type Look, rowColumns, useLook, useZoom } from "./look-pick.ts";
import { StarCover } from "./star.tsx";

type Mark = { label: string; icon?: IconName; tone?: PillTone };
export type GalleryItem = {
  id: string;
  path: string;
  title: string;
  /** 名稱下面的小字；end＝同一行靠右的（食譜的中心）。 */
  sub?: string;
  end?: string;
  pic: Pic | null;
  logo?: boolean;
  tint?: string;
  /** 人物：照片對臉、右下角放獎章。 */
  who?: StarSays;
  gate?: GateResult;
  /** 照片左上角、右下角的小標（等審核、3 影片）。 */
  mark?: Mark;
  corner?: Mark;
  tags: readonly string[];
  /** 找的時候還要比對的字。 */
  words?: string;
};
export type GalleryTag = { key: string; label: string; count?: number };
type Props = Pick<ScreenProps, "title" | "add" | "right" | "onRefresh"> & {
  /** 記住樣子和大小用的名字；每一區不一樣。 */
  where: string;
  /** 分享出去的網址。 */
  url: string;
  hint: string;
  /** undefined＝還沒載好。 */
  items: readonly GalleryItem[] | undefined;
  tags: readonly GalleryTag[];
  first?: Look;
  /** 照片的寬÷高。 */
  ratio?: number;
  fail?: RequestError | null;
  reload: () => Promise<unknown>;
  /** 伺服器幫忙找的（食譜連食材都找得到）：自己拿著搜尋字。 */
  ask?: { q: string; setQ: (v: string) => void };
  /** 搜尋框右邊的一顆（排序）。 */
  tool?: ReactNode;
  /** 放在牆上面的（等審核的那幾份）；正在找、正在挑標籤時不放。 */
  head?: (wall: (items: readonly GalleryItem[]) => ReactNode) => ReactNode;
  /** 挑了某一個標籤時換一種排法。 */
  sortBy?: (tag: string, items: GalleryItem[]) => GalleryItem[];
  empty: { icon: IconName; title: string; body?: string };
};
const ALL = "all";
export function Gallery({ where, title, url, hint, items, tags, first = "grid", ratio = 16 / 9, fail = null, reload, ask, tool, head, sortBy, empty, right, ...page }: Props) {
  const { sp } = useTheme();
  const own = useStay("q", "");
  const [q, setQ] = ask ? [ask.q, ask.setQ] : own;
  const [picked, setTag] = useStay("tag", ALL);
  // 記得的標籤已經沒有了（那一類清空了）：當作全部。
  const tag = tags.some((t) => t.key === picked) ? picked : ALL;
  const [look, setLook] = useLook<Look>(where, first);
  const room = useRoom("wide");
  const zoom = useZoom(where, room, sp(178));
  const slow = useDeferredValue(q);
  const show = useMemo(() => {
    const words = ask ? [] : wordsOf(slow);
    const list = (items ?? []).filter((x) => (tag === ALL || x.tags.includes(tag)) && words.every((w) => `${x.title} ${x.sub ?? ""} ${x.end ?? ""} ${x.words ?? ""} ${x.tags.join(" ")}`.toLowerCase().includes(w)));
    return tag !== ALL && sortBy ? sortBy(tag, list) : list;
  }, [items, slow, tag, ask, sortBy]);
  const per = look === "grid" ? zoom.per : rowColumns(room);
  const gap = look === "grid" ? sp(12) : sp(8);
  const w = Math.floor((room - gap * (per - 1)) / per);
  const wall = (list: readonly GalleryItem[], last = false) => (
    <List
      key={`${look}${per}`}
      items={list}
      keyOf={(x) => x.id}
      columns={per}
      gap={gap}
      rowHeight={look === "grid" ? Math.round(w / ratio) + sp(66) : sp(78)}
      empty={last ? <EmptyState compact icon={q.trim() ? "search" : empty.icon} title={q.trim() ? `找不到「${q.trim()}」` : empty.title} body={q.trim() ? "換一個字，或只打其中一兩個字試試看。" : empty.body} /> : undefined}
      render={(x) => (look === "grid" ? <Tile x={x} w={w} ratio={ratio} /> : <Row x={x} ratio={ratio} />)}
    />
  );
  return (
    <Screen {...page} title={title} up="/find" width="wide" onRefresh={reload} right={<>{right}<ShareButton title={title} url={url} /></>}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        <View style={{ flex: 1 }}>
          <Field kind="search" value={q} onChange={setQ} placeholder={hint} clearable max={60} />
        </View>
        {tool}
      </View>
      {tags.length > 1 ? <Chips scroll value={tag} onChange={setTag} options={[{ key: ALL, label: "全部" }, ...tags]} /> : null}
      <LookBar look={look} setLook={setLook} zoom={zoom} />
      {items ? (
        <>
          {head && !q.trim() && tag === ALL ? head(wall) : null}
          {wall(show, true)}
        </>
      ) : fail ? (
        <ErrorView fail={fail} onRetry={reload} />
      ) : (
        <SkeletonRows count={6} picture />
      )}
    </Screen>
  );
}

type Bar<T extends string> = { look: T; setLook: (v: T) => void; zoom: Pick<ReturnType<typeof useZoom>, "bigger" | "smaller" | "step">; /** 多一種樣子（LINE頻道的動態牆）。 */ more?: { key: T; label: string; icon: IconName } };
/** 縮圖／列表，旁邊是縮圖放大、縮小；看列表時大小用不到，收起來。 */
export function LookBar<T extends string = Look>({ look, setLook, zoom, more }: Bar<T>) {
  const { c } = useTheme();
  const options = [{ key: "grid" as T, label: "縮圖", icon: "grid-outline" as IconName }, { key: "rows" as T, label: "列表", icon: "list-outline" as IconName }, ...(more ? [more] : [])];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <SegmentTabs value={look} onChange={setLook} options={options} />
      </View>
      {look === "grid" ? (
        <>
          <IconButton fixed icon="remove-circle-outline" label="縮圖小一點" color={c.accentText} disabled={!zoom.smaller} onPress={() => zoom.step(-1)} />
          <IconButton fixed icon="add-circle-outline" label="縮圖大一點" color={c.accentText} disabled={!zoom.bigger} onPress={() => zoom.step(1)} />
        </>
      ) : null}
    </View>
  );
}

const Face = ({ x, w, ratio, radius }: { x: GalleryItem; w: number; ratio: number; radius?: number }) =>
  x.who ? <StarCover pic={x.pic} who={x.who} w={w} h={w / ratio} radius={radius ?? 0} /> : <Cover pic={x.pic} title={x.title} tint={x.tint} logo={x.logo} w={w} ratio={ratio} radius={radius} lock={x.gate ? lockText(x.gate) : undefined} />;
const Spot = ({ m, at }: { m: Mark | undefined; at: object }) => (m ? <View style={{ position: "absolute", ...at }}><Pill label={m.label} icon={m.icon} tone={m.tone} /></View> : null);

/** 縮圖的一格：照片、名稱、一行小字。 */
function Tile({ x, w, ratio }: { x: GalleryItem; w: number; ratio: number }) {
  const { c, sp, look } = useTheme();
  return (
    <Press squeeze="row" href={x.path} label={x.title} style={{ flex: 1, backgroundColor: c.surface, borderRadius: look.card.radius, borderWidth: look.card.line ? 1 : 0, borderColor: c.border, overflow: "hidden" }}>
      <View>
        <Face x={x} w={w} ratio={ratio} />
        <Spot m={x.mark} at={{ left: 8, top: 8 }} />
        <Spot m={x.corner} at={{ right: 8, bottom: 8 }} />
      </View>
      <View style={{ flex: 1, padding: sp(w < 130 ? 7 : 10), gap: sp(4), justifyContent: "space-between" }}>
        <Text bold variant={w < 130 ? "callout" : "body"} lines={2} style={BY_WORD}>
          {byWord(x.title)}
        </Text>
        <Under x={x} />
      </View>
    </Press>
  );
}
/** 列表的一列：左邊小照片、右邊名稱。手機一列兩欄，所以照片小、字最多兩行。 */
function Row({ x, ratio }: { x: GalleryItem; ratio: number }) {
  const { c, sp, sz } = useTheme();
  const w = sz(ratio > 1.2 ? 64 : 52);
  return (
    <Press squeeze="row" href={x.path} label={x.title} style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: sp(8), minHeight: sp(70), padding: sp(6), borderRadius: 14, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface }}>
      <View style={{ width: w }}>
        <Face x={{ ...x, gate: undefined }} w={w} ratio={ratio} radius={9} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text bold variant="callout" lines={2} style={BY_WORD}>
          {byWord(x.title)}
        </Text>
        {x.mark ? (
          <Text variant="tiny" bold tone="accent" lines={1}>
            {x.mark.label}
          </Text>
        ) : (
          <Under x={x} tiny />
        )}
      </View>
    </Press>
  );
}
function Under({ x, tiny }: { x: GalleryItem; tiny?: boolean }) {
  const { sp } = useTheme();
  if (!x.sub && !x.end) return null;
  const variant = tiny ? "tiny" : "caption";
  return (
    <View style={{ flexDirection: "row", gap: sp(6), justifyContent: "space-between" }}>
      <Text variant={variant} tone="muted" lines={1} style={{ flexShrink: 1 }}>
        {x.sub ?? ""}
      </Text>
      {x.end && !tiny ? (
        <Text variant={variant} tone="accent" lines={1} style={{ flexShrink: 0, maxWidth: "62%" }}>
          {x.end}
        </Text>
      ) : null}
    </View>
  );
}
