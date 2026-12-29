/**
 * 課程、系列、品牌、中心、標籤、清單、食譜、檔案…每一頁名稱那一塊，和那顆訂閱鈴鐺。全站只有這一個元件，不可以在頁面裡自己另排。
 * 大小、字、順序、數字怎麼寫都在 @shared/title-block.ts；打開第一眼先畫的那一份在 apps/app/stage/view/real/title.ts。
 * 顏色一律用佈景的主色。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import { BELL, bellSay, bellWord, numbersIn, TITLE } from "@shared/title-block.ts";
import { useTheme } from "../theme/index.ts";
import { Icon, type IconName } from "../ui/icon";
import { Press } from "../ui/press";
import { fitLine } from "../ui/fit-line.ts";
import { Text } from "../ui/text.tsx";

export type TitleBlockProps = {
  title: string;
  /** 名稱也可以按（找課打開一格以後：按名稱去它的整頁）。 */
  href?: string;
  /** 名稱上面那一行：系列、中心、分類。有 href 的可以按。 */
  from?: { name: string; href?: string } | null;
  /** 名稱左邊的圖（品牌標誌、標籤的圖）。 */
  leading?: ReactNode;
  /** 名稱下面帶圖示的一行：時間地點、主辦。 */
  note?: { icon: IconName; text: string } | null;
  /** 名稱下面其他要放的（清單的副標題、人物的職業）。 */
  below?: ReactNode;
  /** 一整排數字：用 @shared/title-block.ts 的 headFacts() 做。 */
  facts?: readonly string[];
  /** 最右邊那一顆（訂閱的鈴鐺）。 */
  side?: ReactNode;
  /** 數字那一排固定一行，放不下就縮小字（中心頁）。 */
  oneRow?: boolean;
  /** 數字那一排外面要包東西的（課程頁的轉向提示）。 */
  wrapFacts?: (facts: ReactNode) => ReactNode;
  /** 在小格子裡打開的（找課）：名稱要照寬度縮小，算好給這裡。 */
  fit?: number;
  level?: 1 | 2;
  /** 名稱、檔名可以長按複製。 */
  selectable?: boolean;
};
export function TitleBlock({ title, href, from, leading, note, below, facts = [], oneRow, side, wrapFacts = (x) => x, fit, level = 1, selectable }: TitleBlockProps) {
  const { c, sp } = useTheme();
  const name = (
    <Text role="heading" aria-level={level} bold fixed={fit !== undefined} selectable={selectable} style={{ fontSize: fit ?? TITLE.size, lineHeight: fit ? fit * 1.25 : TITLE.line, fontWeight: `${TITLE.weight}` }}>
      {title}
    </Text>
  );
  return (
    <View style={{ gap: sp(TITLE.gap) }}>
      <View style={{ flexDirection: "row", alignItems: "flex-start", gap: sp(8) }}>
        {leading}
        <View style={{ flex: 1, minWidth: 0, gap: sp(TITLE.inner) }}>
          {from ? (
            <View style={{ flexDirection: "row" }}>
              {from.href ? (
                // 字只有 20 高，手指不好按：四周多出來的留白也算（用負的外距抵掉，版面不變）。
                <Press href={from.href} squeeze="none" style={{ flexShrink: 1, paddingVertical: 13, marginVertical: -13, paddingHorizontal: 8, marginHorizontal: -8 }}>
                  <Text variant="callout" tone="accent" bold>
                    {from.name}
                  </Text>
                </Press>
              ) : (
                <Text variant="callout" tone="muted" style={{ flexShrink: 1 }}>
                  {from.name}
                </Text>
              )}
            </View>
          ) : null}
          {href ? (
            <Press href={href} squeeze="row" label={`打開「${title}」`}>
              {name}
            </Press>
          ) : (
            name
          )}
          {note ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Icon name={note.icon} size={TITLE.noteIcon} color={c.accentText} />
              <Text variant="callout" style={{ flexShrink: 1 }}>
                {note.text}
              </Text>
            </View>
          ) : null}
          {below}
        </View>
        {side}
      </View>
      {facts.length ? wrapFacts(<Facts list={facts} oneRow={oneRow} />) : null}
    </View>
  );
}
/** 一整排，中間一條細線；字放很大時整項換到下一行，不會從中間斷開。oneRow＝不換行，照寬度縮小字。 */
function Facts({ list, oneRow }: { list: readonly string[]; oneRow?: boolean }) {
  const { c, fs, sp } = useTheme();
  const [wide, setWide] = useState(0);
  // 左右留白和細線佔掉的不算；數字是粗體，多留一點。
  const pad = oneRow ? Math.min(sp(TITLE.fact), 6) : sp(TITLE.fact);
  const need = list.join("");
  const size = oneRow ? fitLine(need, wide ? (wide - (list.length - 1) * (pad * 2 + 1)) / 1.04 : null, fs(14), 8) : undefined;
  return (
    // 每一項左邊都有細線；整排往左推一格再裁掉，每一行最前面那一條就看不到。
    <View style={{ overflow: "hidden" }} onLayout={oneRow ? (e) => setWide(e.nativeEvent.layout.width) : undefined}>
      <View style={{ flexDirection: "row", flexWrap: oneRow ? "nowrap" : "wrap", rowGap: sp(TITLE.inner), marginLeft: -(pad + 1) }}>
        {list.map((x) => (
          <View key={x} style={{ paddingHorizontal: pad, borderLeftWidth: 1, borderLeftColor: c.border }}>
            <Text variant="callout" tone="muted" lines={1} fixed={oneRow} style={size ? { fontSize: size } : undefined}>
              {numbersIn(x).map((t, i) => (i % 2 ? <Text key={i} variant="callout" bold fixed={oneRow} style={size ? { fontSize: size } : undefined}>{t}</Text> : t))}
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
