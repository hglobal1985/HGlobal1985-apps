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
/** 對話裡的一則：左邊頭像、白色泡泡、右下角幾點。通知和要按按鈕的卡片都用這一個，排版才會一樣（杜杜龍 2026-12-27）。字放很大時頭像、泡泡、時間改成上下排，泡泡才夠寬，按鈕不會凸出去。 */
export function SaidRow({ kind, face, at, gap = 6, wide, children, ...press }: { /** 有按鈕的卡片撐到一樣寬（按鈕的字才不會擠成兩行）；wide＝一列一列的清單，再寬一點。 */ wide?: boolean; kind: ChatHelper["key"]; /** 這一段的第一則才放頭像。 */ face: boolean; at: string; gap?: number; children: ReactNode; label?: string; href?: string; onPress?: () => void }) {
  const { sz, big } = useTheme();
  const colors = useChatColors();
  const box = { maxWidth: big ? "100%" : 520, flexShrink: 1, minWidth: 0, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 10, gap: 3, backgroundColor: colors.theirs } as const;
  return (
    <View style={{ flexDirection: big ? "column" : "row", alignItems: big ? "flex-start" : "flex-end", gap: big ? 4 : 6, paddingHorizontal: 10, paddingTop: gap }}>
      {big && !face ? null : <View style={{ width: sz(38), flexShrink: 0, alignSelf: "flex-start" }}>{face ? <Helper kind={kind} size={36} /> : null}</View>}
      {press.label ? (
        <Press label={press.label} href={press.href} onPress={press.onPress} disabled={!press.href && !press.onPress} squeeze="row" style={box}>
          {children}
        </Press>
      ) : (
        <View style={{ ...box, ...(big ? { alignSelf: "stretch" } : { flexGrow: 1 }), maxWidth: wide || big ? 520 : 340 }}>{children}</View>
      )}
      <Text variant="tiny" lines={1} style={{ color: colors.side, fontWeight: "400", flexShrink: 0 }}>
        {clockText(at)}
      </Text>
    </View>
  );
}
export function HelperFrame({ kind, rows, note, empty, fail, onRetry, onTop, tail, right, top }: { /** 標題列下面固定的一塊（官方 LINE 的提醒）。 */ top?: ReactNode; kind: ChatHelper["key"]; rows: Said[] | null; note: string; empty: string; fail?: RequestError | null; onRetry?: () => void; onTop?: () => void; /** 接在最下面的（要處理的事）。 */ tail?: ReactNode; right?: ReactNode }) {
  const { c, sp } = useTheme();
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
              <View key={r.key} {...({ dataSet: { k: r.key } } as object)}>
                <SaidRow kind={kind} face={fresh || !i} at={r.at} gap={fresh || !i ? 10 : 6} label={r.label} href={r.href} onPress={r.onPress}>
                  {r.node}
                </SaidRow>
              </View>,
            ];
          })}
          {tail ? (
            <View key="tail" {...({ dataSet: { k: "tail" } } as object)} >
              <DayPill text="要你處理的事" colors={colors} />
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
