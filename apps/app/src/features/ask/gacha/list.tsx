/** 扭蛋的「全部題目」：不分課程，全部一路排下來（杜杜龍 2026-12-31），可以找字。按一題就放進輸入框。 */
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { useTheme } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";
import { Field, flashText, Icon, Press, Text } from "@kit/ui";
import type { AskBag, AskBoard } from "@shared/asks.ts";
import { useDesk } from "../store.ts";
import { findIn } from "./core.ts";
import { isFree, whyNot } from "./index.tsx";
import { Egg } from "./key.tsx";

const PART = 60;

export function GachaList({ bag, board, path, onBack, onPick }: { bag: AskBag; board: AskBoard; path: string; onBack: () => void; onPick: (q: string) => void }) {
  const { c, sp, sz } = useTheme();
  const { text } = useDesk(path);
  const [word, setWord] = useState("");
  const items = findIn(bag.list, word);
  // 題目可能好幾百題：先畫一段，快捲到底再接著畫。
  const [most, setMost] = useState(PART);
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: c.background }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(10), paddingHorizontal: sp(12), paddingVertical: sp(10), backgroundColor: gacha.wall[1] }}>
        <Press label="回扭蛋" onPress={onBack} style={{ minHeight: sz(46), flexDirection: "row", alignItems: "center", gap: sp(7), paddingLeft: sp(8), paddingRight: sp(14), borderRadius: 30, borderWidth: 2.5, borderColor: gacha.ink, backgroundColor: gacha.white }}>
          <Egg size={sz(28)} />
          <Text variant="headline" style={{ color: gacha.ink }}>
            回扭蛋
          </Text>
        </Press>
        <Text bold lines={1} style={{ flex: 1, color: gacha.ink, fontSize: 18 }}>{`全部 ${bag.list.length} 題`}</Text>
      </View>
      <ScrollView {...({ dataSet: { scroll: "" } } as object)} style={{ flex: 1 }} scrollEventThrottle={100} onScroll={({ nativeEvent: e }) => most < items.length && e.contentOffset.y + e.layoutMeasurement.height * 2 > e.contentSize.height && setMost(most + PART)} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: sp(14), padding: sp(12), paddingBottom: sp(24), width: "100%", maxWidth: 760, alignSelf: "center" }}>
        <Field kind="search" placeholder="找題目" value={word} onChange={setWord} />
        {items.length ? (
          <View style={{ borderRadius: 18, borderWidth: 1, borderColor: c.border, backgroundColor: c.surface, overflow: "hidden" }}>
            {items.slice(0, most).map((x) => {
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
          </View>
        ) : (
          <Text center tone="muted" style={{ paddingVertical: sp(30) }}>
            {word.trim() ? `找不到「${word.trim()}」` : "題目都問過了"}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}
