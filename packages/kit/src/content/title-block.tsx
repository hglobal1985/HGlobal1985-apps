/**
 * 課程、系列、品牌、中心、標籤、清單、食譜、檔案…每一頁名稱那一塊，和那顆訂閱鈴鐺。全站只有這一個元件，不可以在頁面裡自己另排。
 * 每一排固定一行，放不下先縮小一點再「…」（第一排的數字一定同一列、寫完整，不可以「…」）；沒有的那一排不出現（杜杜龍 2026-12-29）。
 * 大小、字、順序、數字怎麼寫都在 @shared/title-block.ts；打開第一眼先畫的那一份在 apps/app/stage/view/real/title.ts。
 * 顏色一律用佈景的主色。
 */
import { Fragment, type ReactNode, useState } from "react";
import { View } from "react-native";
import { BELL, BELL_TUCK, bellSay, bellWord, FACT_SHRINK, factWidth, NUMBER_FONT, numbersIn, TITLE, TITLE_SHRINK } from "@shared/title-block.ts";
import { useTheme } from "../theme/index.ts";
import { Icon, type IconName } from "../ui/icon";
import { Press } from "../ui/press";
import { fitLine } from "../ui/fit-line.ts";
import { Text } from "../ui/text.tsx";

export type TitleBlockProps = {
  /** 名稱，一律一行；安麗品牌的中文、英文也在同一行（杜杜龍 2026-12-31，只有找課的格子才分兩行）。 */
  title: string;
  /** 名稱也可以按（找課打開一格以後：按名稱去它的整頁）。 */
  href?: string;
  /** 第二排最前面：系列、中心、分類。有 href 的可以按。 */
  from?: { name: string; href?: string } | null;
  /** 第二排接著寫的日期和時間：用 @shared/watch/when.ts 的 dayLine() 做。 */
  when?: string;
  /** 名稱左邊的圖（品牌標誌、標籤的圖）。 */
  leading?: ReactNode;
  /** 第四排：主辦＋地點，用 @shared/title-block.ts 的 hostLine() 做。 */
  host?: string;
  /** 名稱下面其他要放的（清單的副標題、人物的職業）。 */
  below?: ReactNode;
  /** 第一排的數字：用 @shared/title-block.ts 的 headFacts() 做。 */
  facts?: readonly string[];
  /** 最右邊那一顆（訂閱的鈴鐺）。 */
  side?: ReactNode;
  /** 數字那一排外面要包東西的（課程頁的轉向提示）。 */
  wrapFacts?: (facts: ReactNode) => ReactNode;
  /** 名稱有多寬可以用；已經算好的就給，沒給的自己量（量到以前先照原本的大小）。 */
  room?: number;
  level?: 1 | 2;
  /** 名稱、檔名可以長按複製。 */
  selectable?: boolean;
};
const wideOf = (set: (w: number) => void) => (e: { nativeEvent: { layout: { width: number } } }) => set(e.nativeEvent.layout.width);

export function TitleBlock({ title, href, from, when, leading, host, below, facts = [], side, wrapFacts = (x) => x, room, level = 1, selectable }: TitleBlockProps) {
  const { fs, sp, sz } = useTheme();
  const [wide, setWide] = useState(0);
  const top = fs(TITLE.size);
  // 先縮小一點；縮到底還放不下才「…」。自己把字放大的人，可以縮回沒放大時的大小。
  const size = fitLine(title, room ?? wide, top, Math.min(top, sz(TITLE.size)) * TITLE_SHRINK);
  const name = (
    <View role="heading" aria-level={level}>
      <Text bold fixed lines={1} selectable={selectable} style={{ fontSize: size, lineHeight: (size * TITLE.line) / TITLE.size, fontWeight: `${TITLE.weight}` }}>
        {title}
      </Text>
    </View>
  );
  const tops = [facts.length ? wrapFacts(<Facts list={facts} />) : null, from || when ? <Where from={from} when={when} /> : null].filter(Boolean);
  const main = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(8) }}>
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: sp(TITLE.inner) }} onLayout={wideOf(setWide)}>
        {href ? (
          <Press href={href} squeeze="row" label={`打開「${title}」`}>
            {name}
          </Press>
        ) : (
          name
        )}
        {host ? (
          <Text variant="callout" tone="muted" lines={1}>
            {host}
          </Text>
        ) : null}
        {below}
      </View>
    </View>
  );
  // 上面兩排都有：鈴鐺放在它們右邊，名稱用滿整個寬度。只有一排或都沒有：鈴鐺從最上面開始，在整塊的右邊。
  const beside = (inner: ReactNode, two = false) => (
    <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(8) }}>
      <View style={{ flex: 1, minWidth: 0, gap: sp(TITLE.gap) }}>{inner}</View>
      {two ? <View style={{ marginTop: -sz(BELL_TUCK.up), marginBottom: -sz(BELL_TUCK.down) }}>{side}</View> : side}
    </View>
  );
  const top2 = tops.map((x, i) => <Fragment key={i}>{x}</Fragment>);
  if (!side) return <View style={{ gap: sp(TITLE.gap) }}>{top2}{main}</View>;
  return tops.length > 1 ? <View style={{ gap: sp(TITLE.gap) }}>{beside(top2, true)}{main}</View> : beside(<>{top2}{main}</>);
}
/** 第二排：系列＋日期時間，固定一行。先縮小一點，再放不下就從日期那一頭「…」；系列自己就很長的，兩邊都看得到一段。 */
function Where({ from, when }: Pick<TitleBlockProps, "from" | "when">) {
  const { fs, sp } = useTheme();
  const [wide, setWide] = useState(0);
  const size = fitLine([from?.name, when].filter(Boolean).join("・"), wide, fs(14), fs(14) * TITLE_SHRINK);
  const type = { fontSize: size };
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} onLayout={wideOf(setWide)}>
      {from?.href ? (
        // 字只有 20 高，手指不好按：四周多出來的留白也算（用負的外距抵掉，版面不變）。
        <Press href={from.href} squeeze="none" style={{ flexShrink: 1, minWidth: 0, paddingVertical: 13, marginVertical: -13, paddingHorizontal: sp(8), marginHorizontal: -sp(8) }}>
          <Text variant="callout" tone="accent" bold fixed lines={1} style={type}>
            {from.name}
          </Text>
        </Press>
      ) : from ? (
        <Text variant="callout" tone="muted" fixed lines={1} style={[type, { flexShrink: 1, minWidth: 0 }]}>
          {from.name}
        </Text>
      ) : null}
      {when ? (
        <Text variant="callout" tone="muted" fixed lines={1} style={[type, { flexShrink: 1, minWidth: 0 }]}>
          {from ? `・${when}` : when}
        </Text>
      ) : null}
    </View>
  );
}
const NUMBERS = { fontFamily: NUMBER_FONT };
/** 第一排：中間一條細線，固定一列。照寬度縮小字，每一項都要看得到完整的（杜杜龍 2026-12-30）。 */
function Facts({ list }: { list: readonly string[] }) {
  const { c, fs, sp } = useTheme();
  const [wide, setWide] = useState(0);
  // 左右留白和細線佔掉的不算；數字是粗體，多留一點。
  const pad = Math.min(sp(TITLE.fact), TITLE.fact);
  const room = wide - (list.length - 1) * (pad * 2 + 1);
  const fits = Math.floor((room / factWidth(list)) * 2) / 2;
  const least = 14 * FACT_SHRINK;
  const type = { fontSize: wide ? Math.max(least, Math.min(fs(14), fits)) : fs(14) };
  return (
    <View style={{ overflow: "hidden" }} onLayout={wideOf(setWide)}>
      {/* 整排往左推一格：每一行第一項左邊的細線剛好在外面，看不到。 */}
      <View style={{ flexDirection: "row", flexWrap: wide && fits < least ? "wrap" : "nowrap", marginLeft: -(pad + 1) }}>
        {list.map((x) => (
          <View key={x} style={{ flexShrink: 0, paddingHorizontal: pad, borderLeftWidth: 1, borderLeftColor: c.border }}>
            <Text variant="callout" tone="muted" fixed lines={1} style={type}>
              {numbersIn(x).map((t, i) => (i % 2 ? <Text key={i} variant="callout" bold fixed style={[type, NUMBERS]}>{t}</Text> : t))}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** 全站同一顆訂閱鈕的樣子：鈴鐺，下面小字。off＝現在不能按（照樣看得到，灰色）。按了做什麼看 app 的 features/find/follow.tsx。 */
export function FollowBell({ on, off, onPress }: { on: boolean; off?: boolean; onPress: () => void }) {
  const { c, sz } = useTheme();
  const ink = off ? c.textMuted : c.accentText;
  return (
    <Press label={bellSay(on)} aria-pressed={on} aria-disabled={off} onPress={onPress} style={{ flexShrink: 0, marginLeft: "auto", minWidth: sz(BELL.box), minHeight: sz(BELL.box), alignItems: "center", justifyContent: "center", gap: 2 }}>
      <Icon name={on ? BELL.on : BELL.off} size={BELL.icon} color={ink} />
      <Text variant="caption" bold lines={1} style={{ color: ink }}>
        {bellWord(on)}
      </Text>
    </Press>
  );
}

/** 名稱下面那一排按鈕（讚、留言、收藏、分享…）：平均分寬度。 */
export function ActRow({ children }: { children: ReactNode }) {
  const { sp } = useTheme();
  return <View style={{ flexDirection: "row", gap: sp(8) }}>{children}</View>;
}
export function ActKey({ icon, label, say, on, onPress, href }: { icon: IconName; label: string; say?: string; on?: boolean; onPress?: () => void; href?: string }) {
  const { c, sz } = useTheme();
  return (
    <Press label={say ?? label} aria-pressed={on} sound={on === undefined ? "tap" : false} onPress={onPress} href={href} style={{ flex: 1, minHeight: sz(58), borderRadius: 12, borderWidth: 1, borderColor: on ? c.accent : c.border, backgroundColor: on ? c.accentSoft : c.surface, alignItems: "center", justifyContent: "center", gap: 2 }}>
      <Icon name={icon} size={24} color={c.accentText} />
      <Text variant="caption" bold tone="accent" lines={1}>
        {label}
      </Text>
    </Press>
  );
}
