/** 三位 AI助理的對話畫面：和聊天室同一種長相，只能看、不能打字；最下面一行說明為什麼。 */
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { RequestError } from "@kit/data";
import { useTheme } from "@kit/theme";
import { shadow } from "@kit/theme/tokens.ts";
import { ErrorView, Loading, Press, Text, TopBar } from "@kit/ui";
import { usePageTitle } from "@kit/ui/page-title";
import { HELPER_NAME, type ChatHelper } from "@shared/chat.ts";
import { DayPill } from "./bubble.tsx";
import { clockText, dayText } from "./core.ts";
import { Helper } from "./face.tsx";
import { Backdrop } from "./backdrop.tsx";
import { useChatColors } from "./look.ts";
import { Scroller } from "./scroll";

/** 一則：新的在最下面。node＝泡泡裡面的東西；href＝點了去哪裡。 */
export type Said = { key: string; at: string; node: ReactNode; href?: string; onPress?: () => void; label: string };
export function HelperFrame({ kind, rows, note, empty, fail, onRetry, onTop, tail, right, top }: { /** 標題列下面固定的一塊（官方 LINE 的提醒）。 */ top?: ReactNode; kind: ChatHelper["key"]; rows: Said[] | null; note: string; empty: string; fail?: RequestError | null; onRetry?: () => void; onTop?: () => void; /** 接在最下面的（要處理的事）。 */ tail?: ReactNode; right?: ReactNode }) {
  const { c, sp, sz } = useTheme();
  const colors = useChatColors();
  const safe = useSafeAreaInsets();
  const [, setAway] = useState(false);
  usePageTitle(HELPER_NAME[kind]);
  let day = "";
  const none = rows && !rows.length && !tail;
  return (
    <View style={{ flex: 1, minHeight: 0, backgroundColor: colors.back }}>
      <Backdrop />
      <TopBar title={HELPER_NAME[kind]} up="/chat" leading={<Helper kind={kind} size={36} />} right={right} />
      {top}
      {!rows || none ? (
        <View style={{ flex: 1, justifyContent: "center", padding: sp(24) }}>
          {none ? (
            <View style={{ alignSelf: "center", borderRadius: 20, backgroundColor: c.surface, padding: sp(18), maxWidth: 420 }}>
              <Text center>{empty}</Text>
            </View>
          ) : fail ? (
            <View style={{ borderRadius: 20, backgroundColor: c.surface, padding: sp(16) }}>
              <ErrorView fail={fail} onRetry={onRetry} />
            </View>
          ) : (
            <Loading />
          )}
        </View>
      ) : (
        <Scroller ref={null} turn={1} start={null} onTop={onTop ?? (() => undefined)} onAway={setAway} label={HELPER_NAME[kind]}>
          {rows.flatMap((r, i) => {
            const d = dayText(r.at);
            const fresh = d !== day;
            day = d;
            return [
              fresh ? (
                <View key={`d${d}`} {...({ dataSet: { k: `d${d}` } } as object)}>
                  <DayPill text={d} colors={colors} />
                </View>
              ) : null,
              <View key={r.key} {...({ dataSet: { k: r.key } } as object)} style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, paddingTop: fresh || !i ? 10 : 6 }}>
                <View style={{ width: sz(38), alignSelf: "flex-start" }}>{fresh || !i ? <Helper kind={kind} size={36} /> : null}</View>
                <Press label={r.label} href={r.href} onPress={r.onPress} disabled={!r.href && !r.onPress} squeeze="row" style={{ maxWidth: 520, flexShrink: 1, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 3, backgroundColor: colors.theirs }}>
                  {r.node}
                </Press>
                <Text variant="tiny" lines={1} style={{ color: colors.side, fontWeight: "400", flexShrink: 0 }}>
                  {clockText(r.at)}
                </Text>
              </View>,
            ];
          })}
          {tail ? (
            <View key="tail" {...({ dataSet: { k: "tail" } } as object)} style={{ paddingHorizontal: 10, paddingTop: 14, width: "100%", maxWidth: 620 }}>
              {tail}
            </View>
          ) : null}
        </Scroller>
      )}
      <View style={{ backgroundColor: c.bar, boxShadow: shadow.nav, paddingHorizontal: sp(16), paddingTop: 12, paddingBottom: 12 + safe.bottom }}>
        <Text variant="callout" tone="muted" center>
          {note}
        </Text>
      </View>
    </View>
  );
}
