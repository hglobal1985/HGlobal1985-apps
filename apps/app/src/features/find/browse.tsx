/** 找課頁（還沒打字）。收起：一鍵標籤、三個找法、兩欄抽屜、幫我挑一門；展開：只留那一區（open-head.tsx）。 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { type HostInstance, type ScrollViewInstance, View } from "react-native";
import { useApi } from "@kit/data";
import { useLayout, useReducedMotion, useTheme } from "@kit/theme";
import { CardGrid, ErrorView, Icon, lazyPart, Press, Skeleton, Text, type IconName } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import type { FindPage } from "@shared/walk/find.ts";
import { Drawers, drawerGrid } from "./drawers.tsx";
import { openHead, typed, useOpenHead } from "./memory.ts";
import { HEAD_LOOK } from "./looks.ts";
import { flyFrom, spotsIn, type Spots } from "./motion";
import { OpenHead } from "./open-head.tsx";
import { onShake, shakeState } from "./shake";

const Gift = lazyPart(() => import("./gift"));

export function Browse({ head, here, page, onJump, onWord, onPick, onTalk }: { /** 從首頁的捷徑進來：展開這一區。 */ head?: HeadKey; /** 人在這一頁。 */ here: boolean; page: RefObject<ScrollViewInstance | null>; /** 展開了：網址上的 ?head= 拿掉，下次按同一個捷徑才會再展開。 */ onJump: () => void; onWord: (q: string) => void; onPick: () => void; onTalk: () => void }) {
  const { sp, simple } = useTheme();
  const quiet = useReducedMotion() || simple;
  const { data, fail, loading, reload } = useApi<FindPage>("/find");
  const box = useRef<HostInstance>(null);
  const [gift, setGift] = useState(false);
  useEffect(() => {
    if (data) typed.minutes = data.minutes;
  }, [data]);
  const key = useOpenHead();
  const now = data?.heads.find((h) => h.key === key && h.tiles.length);
  // 展開、收起：先記住圖示在哪裡，畫面換好以後從那裡飛過去。
  const from = useRef<Spots | null>(null);
  const turn = useCallback(
    (k: HeadKey | "") => {
      if (!quiet && !!k !== !!key) from.current = spotsIn(box.current);
      openHead(k);
    },
    [quiet, key],
  );
  const shown = now?.key ?? "";
  const was = useRef(shown);
  useLayoutEffect(() => {
    if (was.current === shown) return;
    was.current = shown;
    page.current?.scrollTo({ y: 0, animated: false });
    if (from.current) flyFrom(box.current, from.current);
    from.current = null;
  }, [shown, page]);
  const jumped = useRef(onJump);
  useEffect(() => {
    jumped.current = onJump;
  }, [onJump]);
  useEffect(() => {
    if (!head) return;
    openHead(head);
    jumped.current();
  }, [head]);
  const ready = here && !!data && !now && !gift && !simple;
  useEffect(() => (ready && shakeState() === "on" ? onShake(() => setGift(true)) : undefined), [ready]);
  if (loading) return <Wait />;
  if (!data) return <ErrorView fail={fail} onRetry={reload} />;
  return (
    <View ref={box} style={{ gap: sp(14) }}>
      {now ? (
        <OpenHead heads={data.heads} head={now} onGo={turn} onClose={() => turn("")} />
      ) : (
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
          <Drawers heads={data.heads} onOpen={turn} />
          <GiftBar onPress={() => setGift(true)} />
        </>
      )}
      {gift ? <Gift onClose={() => setGift(false)} /> : null}
    </View>
  );
}
function GiftBar({ onPress }: { onPress: () => void }) {
  const { c, sz, sp, simple } = useTheme();
  const [can] = useState(shakeState);
  return (
    <Press squeeze="row" onPress={onPress} onPressIn={() => void Gift.load()} label="幫我挑一門" style={{ flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(62), paddingHorizontal: sp(16), paddingVertical: sp(9), borderRadius: 16, backgroundColor: c.accent }}>
      <Icon name="ph-gift-fill" size={30} color={c.gold} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="headline" tone="onAccent">
          幫我挑一門
        </Text>
        <Text variant="caption" tone="onAccent">
          {can === "on" && !simple ? "搖一搖手機，或按這裡拆禮物" : "不知道看什麼？按這裡拆禮物"}
        </Text>
      </View>
      <Icon name="chevron-forward" size={18} color={c.textOnAccent} />
    </Press>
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

function Wait() {
  const { sp, sz } = useTheme();
  const { large } = useLayout();
  return (
    <View style={{ gap: sp(14) }}>
      <Skeleton height={sz(38)} width="70%" radius={19} />
      <Skeleton height={sz(large ? 46 : 76)} radius={14} />
      <CardGrid {...drawerGrid(large)}>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
          <Skeleton key={n} height={sz(64)} radius={14} />
        ))}
      </CardGrid>
    </View>
  );
}
/** 首頁的捷徑帶來的 ?head=；亂寫的不理。 */
export const headOf = (v: string | undefined): HeadKey | undefined => (v && v in HEAD_LOOK ? (v as HeadKey) : undefined);
