/** 找課頁（還沒打字）：一鍵標籤、三個找法、分色的標題列。按標題列展開大卡，再按收起來。 */
import { useEffect, useRef } from "react";
import { type HostInstance, View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useTheme } from "@kit/theme";
import { BigCard } from "@kit/content";
import { CountPill, ErrorView, FillGrid, Icon, Press, Skeleton, Text, type IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import type { FindHead, FindPage } from "@shared/walk/find.ts";
import { headsNow, openHeads, toggleHead, typed } from "./memory.ts";
import { HEAD_LOOK } from "./looks.ts";

export function Browse({ head, onJump, onWord, onPick, onTalk }: { head?: string; onJump: () => void; onWord: (q: string) => void; onPick: () => void; onTalk: () => void }) {
  const { sp, simple } = useTheme();
  const { data, fail, loading, reload } = useApi<FindPage>("/find");
  useEffect(() => {
    if (data) typed.minutes = data.minutes;
  }, [data]);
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
        <Way icon="mic" title="用說的" onPress={onTalk} />
        {simple ? null : <Way icon="ph-funnel-fill" title="依類別" onPress={onPick} />}
        <Way icon="ph-users-three-fill" title="找人物" href="/find?tab=people" />
      </View>
      <View style={{ gap: sp(4) }}>
        {data.heads.map((h) => (
          <Head key={h.key} head={h} jump={h.key === head} onJump={onJump} />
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
function Way({ icon, title, href, onPress }: { icon: IconName; title: string; href?: string; onPress?: () => void }) {
  const { c, sz, sp } = useTheme();
  // 平板、電腦：圖示和字排成一行，高度只要一半，下面的課才露得出來（杜杜龍 2026-12-27）。
  const { large } = useLayout();
  return (
    <Press href={href} onPress={onPress} style={{ flex: 1, minWidth: 0, flexDirection: large ? "row" : "column", alignItems: "center", justifyContent: "center", gap: sp(large ? 8 : 3), minHeight: sz(large ? 46 : 76), borderRadius: 14, backgroundColor: c.surface, borderWidth: 1, borderColor: c.border }}>
      <Icon name={icon} size={28} color={c.accentText} />
      <Text bold>{title}</Text>
    </Press>
  );
}

function Head({ head: h, jump, onJump }: { head: FindHead; /** 從首頁的捷徑進來：展開並捲到這一列。 */ jump: boolean; /** 捲到了：網址上的 ?head= 拿掉，下次按同一個捷徑才會再展開。 */ onJump: () => void }) {
  const { c, tint, sz, sp } = useTheme();
  const list = openHeads.use() ?? headsNow();
  const box = useRef<HostInstance>(null);
  const direct = !h.tiles.length;
  const open = !direct && list.includes(h.key);
  const look = HEAD_LOOK[h.key];
  const ink = tint(look.tint);
  const jumped = useRef(onJump);
  useEffect(() => {
    jumped.current = onJump;
  }, [onJump]);
  useEffect(() => {
    if (!jump) return;
    toggleHead(h.key, true);
    const t = setTimeout(() => {
      (box.current as unknown as { scrollIntoView?: (o: object) => void } | null)?.scrollIntoView?.({ block: "start", behavior: "smooth" });
      jumped.current();
    }, 120);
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
          <FillGrid items={h.tiles} keyOf={(t) => `${t.kind}:${t.id}`} min={158} max={5} render={(t, w) => <BigCard tile={t} width={w} />} />
        </View>
      ) : null}
    </View>
  );
}
function Wait() {
  const { large } = useLayout();
  return (
    <>
      <Skeleton height={38} width="70%" radius={19} />
      <Skeleton height={large ? 46 : 76} radius={14} />
      {[1, 2, 3, 4, 5].map((n) => (
        <Skeleton key={n} height={58} radius={8} />
      ))}
    </>
  );
}
/** 首頁的捷徑帶來的 ?head=；亂寫的不理。 */
export const headOf = (v: string | undefined): HeadKey | undefined => (v && v in HEAD_LOOK ? (v as HeadKey) : undefined);
