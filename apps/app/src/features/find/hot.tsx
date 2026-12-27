/** 不用打字就能找的：搜尋框正下方那一列「大家常找」，永遠只有一列，左右滑；放不下的那一邊淡出（用滑鼠的電腦多一顆箭頭）。搜尋的時候也留著，下面的畫面才不會上下跳。 */
import { useCallback, useRef, useState } from "react";
import { ScrollView, type ScrollViewInstance, View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { IconButton, Press, Skeleton, Text } from "@kit/ui";

export function Tag({ label, on, onPress }: { label: string; /** 現在找的就是它。 */ on?: boolean; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  // 看起來小小一顆，按得到的範圍一樣有 48。
  return (
    <Press onPress={onPress} label={label} aria-pressed={on} style={{ minHeight: Math.max(48, sz(46)), justifyContent: "center" }}>
      <View style={{ minHeight: sz(34), justifyContent: "center", paddingHorizontal: sp(13), borderRadius: 999, backgroundColor: on ? c.accent : c.accentSoft }}>
        <Text variant="callout" bold lines={1} style={{ color: on ? c.textOnAccent : c.accentText }}>
          {label}
        </Text>
      </View>
    </Press>
  );
}
/** 兩邊淡出幾點。 */
const FADE = 26;
/** tags＝null 是還沒讀到：先畫幾顆灰的佔位置。now＝正在找的字。 */
export function HotRow({ tags, now, onWord }: { tags: readonly string[] | null; now: string; onWord: (q: string) => void }) {
  const { c, sz, sp } = useTheme();
  const { gutter, desk } = useLayout();
  const box = useRef<ScrollViewInstance>(null);
  const size = useRef({ x: 0, view: 0, all: 0 });
  const [more, setMore] = useState({ left: false, right: true });
  const look = useCallback((next: Partial<{ x: number; view: number; all: number }>) => {
    const { x, view, all } = Object.assign(size.current, next);
    const [left, right] = [x > 4, x + view < all - 4];
    setMore((had) => (had.left === left && had.right === right ? had : { left, right }));
  }, []);
  if (tags && !tags.length) return null;
  const edge = `linear-gradient(90deg, transparent, black ${more.left ? FADE : 0}px, black calc(100% - ${more.right ? FADE : 0}px), transparent)`;
  const turn = (way: 1 | -1) => box.current?.scrollTo({ x: size.current.x + way * size.current.view * 0.7, animated: true });
  return (
    // 按得到的範圍比膠囊高：上下各收回幾點，才不會和搜尋框離太遠。左右伸到螢幕邊，淡出才像是從外面滑進來的。
    <View style={{ marginHorizontal: -gutter, marginVertical: -sp(6) }}>
      <ScrollView
        ref={box}
        horizontal
        role="group"
        aria-label="大家常找"
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={(e) => look({ x: e.nativeEvent.contentOffset.x })}
        onLayout={(e) => look({ view: e.nativeEvent.layout.width })}
        onContentSizeChange={(all) => look({ all })}
        style={[{ flexGrow: 0 }, { maskImage: edge, WebkitMaskImage: edge } as object]}
        contentContainerStyle={{ gap: sp(7), paddingHorizontal: gutter, alignItems: "center" }}
      >
        {tags ? tags.map((t) => <Tag key={t} label={t} on={t === now} onPress={() => onWord(t)} />) : WAIT.map((w) => (
          <View key={w} style={{ height: Math.max(48, sz(46)), justifyContent: "center" }}>
            <Skeleton height={34} width={w} radius={17} />
          </View>
        ))}
      </ScrollView>
      {desk ? ([[more.left, "chevron-back", "往左看", -1], [more.right, "chevron-forward", "往右看", 1]] as const).map(([on, icon, label, way]) => on && tags ? (
        <View key={way} style={[{ position: "absolute", top: 0, bottom: 0, justifyContent: "center", backgroundColor: c.bar }, way < 0 ? { left: 0 } : { right: 0 }]}>
          <IconButton icon={icon} label={label} size={20} onPress={() => turn(way)} />
        </View>
      ) : null) : null}
    </View>
  );
}
const WAIT = [68, 84, 60, 96, 72, 88];
