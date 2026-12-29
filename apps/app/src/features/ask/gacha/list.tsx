/** 扭蛋的「全部題目」：照哪一堂課分類，找得到、一路往下看，不用左右滑。按一題就放進輸入框。 */
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { Field, flashText, Icon, Press, Text } from "@kit/ui";
import type { AskBag, AskBoard } from "@shared/asks.ts";
import { useDesk } from "../store.ts";
import { sections } from "./core.ts";
import { isFree, whyNot } from "./index.tsx";
import { Egg } from "./key.tsx";

/** 分類先露出幾個；看全部時一堂先列幾題。 */
const FEW = 6;
const EACH = 6;
const colorOf = (g: number): string => gacha.caps[g % gacha.caps.length]![1];

export function GachaList({ bag, board, path, onBack, onPick }: { bag: AskBag; board: AskBoard; path: string; onBack: () => void; onPick: (q: string) => void }) {
  const { c, sp, sz, dark, big } = useTheme();
  const { text } = useDesk(path);
  const [only, setOnly] = useState<number | null>(null);
  const [word, setWord] = useState("");
  const [wide, setWide] = useState(false);
  const [open, setOpen] = useState<readonly number[]>([]);
  const cats = bag.groups.map((x, g) => ({ ...x, g, n: bag.list.filter((y) => y.g === g).length })).filter((x) => x.n);
  // 選了收起來的那一個，它還是要看得到。
  const shown = wide ? cats : cats.filter((x, i) => i < FEW || x.g === only);
  const list = sections(bag, only, word);
  const chip = (key: string, on: boolean, label: string, n: number, color: string | null, press: () => void) => (
    <Press key={key} label={`${label}，${n} 題`} aria-pressed={on} onPress={press} style={{ maxWidth: "100%", minHeight: sz(44), flexDirection: "row", alignItems: "center", gap: sp(7), paddingLeft: sp(color ? 9 : 14), paddingRight: sp(14), paddingVertical: sp(5), borderRadius: 24, borderWidth: 2, borderColor: on ? gacha.ink : c.border, backgroundColor: on ? gacha.tip : c.surface }}>
      {color ? <Egg size={sz(24)} color={color} /> : null}
      <Text variant="callout" bold lines={2} style={{ flexShrink: 1, ...(on ? { color: gacha.ink } : null) }}>
        {label}
      </Text>
      <Text variant="callout" bold tone="muted" style={on ? { color: gacha.soft } : null}>
        {n}
      </Text>
    </Press>
  );
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: c.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(12), paddingVertical: sp(10), backgroundColor: gacha.wall[1] }}>
        <Press label="回扭蛋" onPress={onBack} style={{ minHeight: sz(46), flexDirection: "row", alignItems: "center", gap: sp(7), paddingLeft: sp(8), paddingRight: sp(14), borderRadius: 30, borderWidth: 2.5, borderColor: gacha.ink, backgroundColor: gacha.white }}>
          <Egg size={sz(28)} />
          <Text variant="headline" style={{ color: gacha.ink }}>
            回扭蛋
          </Text>
        </Press>
        {/* 字放得很大時不寫：下面第一個分類就是「全部」。 */}
        {big ? null : <Text bold lines={1} style={{ flex: 1, color: gacha.ink, fontSize: 18 }}>{`全部 ${bag.list.length} 題`}</Text>}
      </View>
      <ScrollView {...({ dataSet: { scroll: "" } } as object)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: sp(14), padding: sp(12), paddingBottom: sp(24), width: "100%", maxWidth: 760, alignSelf: "center" }}>
        <Field kind="search" placeholder="找題目、課名" value={word} onChange={setWord} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
          {chip("all", only === null, "全部", bag.list.length, null, () => setOnly(null))}
          {shown.map((x) => chip(x.id, only === x.g, x.title, x.n, colorOf(x.g), () => setOnly(only === x.g ? null : x.g)))}
          {cats.length > FEW ? (
            <Press label={wide ? "收起分類" : `看全部 ${cats.length} 堂`} aria-expanded={wide} onPress={() => setWide(!wide)} style={{ minHeight: sz(44), flexDirection: "row", alignItems: "center", gap: sp(4), paddingHorizontal: sp(12) }}>
              <Text variant="callout" bold tone="accent">
                {wide ? "收起" : `看全部 ${cats.length} 堂`}
              </Text>
              <Icon name={wide ? "chevron-up" : "chevron-down"} size={18} color={c.accentText} />
            </Press>
          ) : null}
        </View>
        {list.length ? null : (
          <Text center tone="muted" style={{ paddingVertical: sp(30) }}>
            {word.trim() ? `找不到「${word.trim()}」` : "題目都問過了"}
          </Text>
        )}
        {list.map(({ g, items }) => {
          const all = only !== null || !!word.trim() || open.includes(g) || items.length <= EACH + 2;
          const rows = all ? items : items.slice(0, EACH);
          return (
            <View key={g} style={{ borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(12), paddingVertical: sp(10), borderLeftWidth: 6, borderColor: colorOf(g), backgroundColor: dark ? c.surfaceMuted : gacha.cream }}>
                <Egg size={sz(30)} color={colorOf(g)} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text role="heading" aria-level={2} variant="headline">
                    {bag.groups[g]!.title}
                  </Text>
                  {bag.groups[g]!.sub ? (
                    <Text variant="caption" tone="muted">
                      {bag.groups[g]!.sub}
                    </Text>
                  ) : null}
                </View>
                <Text variant="callout" bold tone="muted">{`${items.length} 題`}</Text>
              </View>
              {rows.map((x) => {
                const on = text === x.q;
                const why = whyNot(board, x.q);
                return (
                  <Press key={x.q} label={why ? `${x.q}（${why}）` : `放進輸入框：${x.q}`} aria-pressed={on} squeeze="row" onPress={() => (why ? flashText(why, "plain") : onPick(x.q))} style={{ minHeight: sz(52), flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(14), paddingVertical: sp(8), borderTopWidth: 1, borderColor: c.border, backgroundColor: on ? c.accentSoft : undefined }}>
                    <Text bold tone={why ? "muted" : on ? "accent" : undefined} style={{ flex: 1 }}>
                      {x.q}
                    </Text>
                    {isFree(board, x.q) ? (
                      <Text variant="caption" bold tone={why ? "muted" : "accent"}>
                        免扣次數
                      </Text>
                    ) : null}
                    <Icon name={on ? "checkmark-circle" : "arrow-down-circle-outline"} size={24} color={on ? c.accent : c.textMuted} />
                  </Press>
                );
              })}
              {all ? null : (
                <Press label={`看這一堂全部 ${items.length} 題`} squeeze="row" onPress={() => setOpen([...open, g])} style={{ minHeight: sz(48), alignItems: "center", justifyContent: "center", borderTopWidth: 1, borderColor: c.border }}>
                  <Text variant="callout" bold tone="accent">{`看這一堂全部 ${items.length} 題`}</Text>
                </Press>
              )}
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}
