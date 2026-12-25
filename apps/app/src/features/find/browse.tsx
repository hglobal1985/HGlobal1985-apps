/** 找課頁（還沒打字）：一鍵標籤、兩個找法、分色的標題列。按標題列展開大卡，再按收起來。 */
import { useEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { useApi } from "@kit/data";
import { useTheme } from "@kit/theme";
import { BigCard } from "@kit/content";
import { CardGrid, CountPill, ErrorView, Icon, Press, Skeleton, Text, type IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import type { FindHead, FindPage } from "@shared/walk/find.ts";
import { headsNow, openHeads, toggleHead } from "./memory.ts";
import { HEAD_LOOK } from "./looks.ts";

export function Browse({ head, onWord, onPick }: { head?: string; onWord: (q: string) => void; onPick: () => void }) {
  const { sp } = useTheme();
  const { data, fail, loading, reload } = useApi<FindPage>("/find");
  if (loading) return <Wait />;
  if (!data) return <ErrorView fail={fail} onRetry={reload} />;
  return (
    <>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: sp(8) }}>
        {data.tags.map((t) => (
          <Tag key={t} label={t} onPress={() => onWord(t)} />
        ))}
      </View>
      <View style={{ flexDirection: "row", gap: sp(10) }}>
        <Way icon="ph-funnel-fill" title="依類別找" sub="分類、品牌、獎銜、職稱" onPress={onPick} />
        <Way icon="ph-users-three-fill" title="找人物" sub="上台分享的老師" href="/find?tab=people" />
      </View>
      <View style={{ gap: sp(4) }}>
        {data.heads.map((h) => (
          <Head key={h.key} head={h} jump={h.key === head} />
        ))}
      </View>
    </>
  );
}
export function Tag({ label, onPress }: { label: string; onPress: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press onPress={onPress} style={{ minHeight: sz(38), justifyContent: "center", paddingHorizontal: sp(13), borderRadius: 999, backgroundColor: c.accentSoft }}>
      <Text variant="callout" bold tone="accent">
        {label}
      </Text>
    </Press>
  );
}
function Way({ icon, title, sub, href, onPress }: { icon: IconName; title: string; sub: string; href?: string; onPress?: () => void }) {
  const { c, sz, sp } = useTheme();
  return (
    <Press squeeze="row" href={href} onPress={onPress} style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: sp(9), minHeight: sz(62), paddingHorizontal: sp(12), paddingVertical: sp(8), borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      <Icon name={icon} size={25} color={c.accentText} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold>{title}</Text>
        <Text variant="caption" tone="muted" lines={2}>
          {sub}
        </Text>
      </View>
    </Press>
  );
}

function Head({ head: h, jump }: { head: FindHead; /** 從首頁的捷徑進來：展開並捲到這一列。 */ jump: boolean }) {
  const { c, tint, sz, sp } = useTheme();
  const list = openHeads.use() ?? headsNow();
  const box = useRef<HostInstance>(null);
  const direct = !h.tiles.length;
  const open = !direct && list.includes(h.key);
  const look = HEAD_LOOK[h.key];
  const ink = tint(look.tint);
  useEffect(() => {
    if (!jump) return;
    toggleHead(h.key, true);
    const t = setTimeout(() => (box.current as unknown as { scrollIntoView?: (o: object) => void } | null)?.scrollIntoView?.({ block: "start", behavior: "smooth" }), 120);
    return () => clearTimeout(t);
  }, [jump, h.key]);
  return (
    <View ref={box}>
      <Press
        squeeze="row"
        href={direct ? (h.href ?? undefined) : undefined}
        onPress={direct ? undefined : () => toggleHead(h.key, !open)}
        aria-expanded={direct ? undefined : open}
        style={{ flexDirection: "row", alignItems: "center", gap: sp(10), minHeight: sz(62), borderBottomWidth: 3, borderBottomColor: ink }}
      >
        <Icon name={look.icon} size={28} color={ink} />
        <Text variant="title" style={{ flexShrink: 1, color: ink }}>
          {h.title}
        </Text>
        <CountPill count={h.count} />
        <View style={{ flex: 1 }} />
        <Text variant="callout" bold tone="muted">
          {direct ? "開啟" : open ? "收起" : "展開"}
        </Text>
        <Icon name={direct ? "chevron-forward" : open ? "chevron-up" : "chevron-down"} size={18} color={c.textMuted} />
      </Press>
      {open ? (
        <View style={{ paddingVertical: sp(14) }}>
          <CardGrid min={158} max={5}>
            {h.tiles.map((t) => (
              <BigCard key={`${t.kind}:${t.id}`} tile={t} width={220} />
            ))}
          </CardGrid>
        </View>
      ) : null}
    </View>
  );
}
const Wait = () => (
  <>
    <Skeleton height={38} width="70%" radius={19} />
    <Skeleton height={62} radius={14} />
    {[1, 2, 3, 4, 5].map((n) => (
      <Skeleton key={n} height={58} radius={8} />
    ))}
  </>
);
/** 首頁的捷徑帶來的 ?head=；亂寫的不理。 */
export const headOf = (v: string | undefined): HeadKey | undefined => (v && v in HEAD_LOOK ? (v as HeadKey) : undefined);
