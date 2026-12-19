import { Fragment, useRef, useState, type ElementRef, type ReactNode } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useModeProfile } from "@/lib/app-mode";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { ErrorView, LoadingView } from "@/ui";
import { NO_PULL } from "@/ui/screen";
import { clockLabel, dayKey, dayLabel, useChatColors } from "./chat-ui";
import { RoleAvatar } from "./role-avatars";
import { LinkCard } from "./chat-file";
import { useReadOnlyMsgMenu } from "./chat-msg-menu";
import { CHAT_MSGS_ID, useNoBrowserLongPress } from "./chat-no-select";
import { DateJumpSheet, FindBar, Hl, useLocalFind, useRowScroll } from "./chat-find";

/**
 * 2026-12-18 杜杜龍更正：這裡**只顯示上傳成功的每一筆網址**（可以點開），我打的字、機器人的說明、[照片] 標示都不顯示（後端 lineLinksOnly 先挑好）。
 * 聊天頁的「LINE助理」分類（杜杜龍 2026-12-18）：我和 LINE 官方帳號「寰宇行動大學」互傳的紀錄，畫面和真人聊天室一樣：
 * 我傳的在右邊（綠色）、LINE助理回的在左邊（人像頭像）、依日期分隔、最新的在最下面（打開自動捲到最底）。
 * 紀錄從 2026-12-18 開始記（以前的 LINE 沒有留紀錄）；照片、影片、檔案只顯示「[照片]」這類標示，檔案在 LINE雲頻道。
 * 這裡不能打字；要跟 LINE助理說話請到 LINE。後端：GET /chat/line（core/chat-line.ts）。
 */
type LineLog = { bound: boolean; msgs: { dir: "in" | "out"; body: string; at: string }[] };

export function LineChat({ top, banner, find = null }: { top: ReactNode; banner?: ReactNode; /** 放大鏡搜尋中的文字（null＝沒在搜尋；杜杜龍 2026-12-18）。 */ find?: string | null }) {
  const { c } = useTheme();
  const cc = useChatColors();
  const insets = useSafeAreaInsets();
  const fs = useModeProfile().bigLayout ? 20 : 16;
  const { data, error, loading, reload } = useApi<LineLog>("/chat/line");
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const stick = useRef(true);
  const msgs = data?.msgs ?? [];
  const { place, go } = useRowScroll(scroller as never);
  const lf = useLocalFind(msgs.map((m, i) => ({ key: i, text: m.body, at: m.at })), find, go, stick);
  const [dateSheet, setDateSheet] = useState(false);
  // 長按＝和真人聊天室同一個選單（共用 useReadOnlyMsgMenu，杜杜龍 2026-12-18）。
  const mm = useReadOnlyMsgMenu("要跟 AI助理(LINE) 說話，請到 LINE 官方帳號「寰宇行動大學」");
  useNoBrowserLongPress();
  const hl = (t: string, i: number) => (lf.k ? <Hl text={t} q={lf.k} cur={lf.curIn(i)} /> : t);
  const chip = (label: string) => (
    <View style={{ alignSelf: "center", marginTop: 12, marginBottom: 4, paddingHorizontal: 12, paddingVertical: 3, borderRadius: 12, backgroundColor: cc.chip }}>
      <Text style={{ color: "#FFFFFF", fontSize: 12 }}>{label}</Text>
    </View>
  );
  const theirs = (body: ReactNode, show: boolean, at?: string, key?: number, onLong?: (e: GestureResponderEvent) => void) => (
    <View onLayout={key != null ? place(key) : undefined} style={{ flexDirection: "row", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
      <View style={{ width: 36, alignSelf: "flex-start" }}>{show ? <RoleAvatar kind="line" size={36} /> : null}</View>
      <Pressable onLongPress={onLong} delayLongPress={400} disabled={!onLong} accessibilityHint={onLong ? "長按可以複製、分享" : undefined} style={{ maxWidth: "72%", paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: cc.theirs }}>{body}</Pressable>
      {at ? <Text style={{ fontSize: 11, color: cc.meta }}>{clockLabel(at)}</Text> : null}
    </View>
  );
  return (
    <View style={{ flex: 1, backgroundColor: cc.room }} {...NO_PULL}>
      <View style={[styles.top, { backgroundColor: c.background, borderBottomColor: c.border, paddingTop: insets.top + space.sm }]}>{top}</View>
      <ScrollView
        ref={scroller}
        nativeID={CHAT_MSGS_ID}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingVertical: space.md }}
        scrollEventThrottle={100}
        onScroll={(e) => {
          const n = e.nativeEvent;
          stick.current = n.contentOffset.y + n.layoutMeasurement.height >= n.contentSize.height - 80;
        }}
        onContentSizeChange={() => stick.current && scroller.current?.scrollToEnd({ animated: false })}
      >
        {banner}
        {error && !data ? <ErrorView message={error} onRetry={reload} /> : null}
        {loading && !data ? <LoadingView /> : null}
        {data && !msgs.length
          ? theirs(
              <Text style={{ fontSize: fs, lineHeight: fs + 6, color: cc.ink }}>
                {data.bound ? "我是 AI助理(LINE)。你在 LINE 官方帳號「寰宇行動大學」上傳成功的每一個檔案，網址都會列在這裡。" : "你還沒有綁定 LINE。到 LINE 加「寰宇行動大學」官方帳號為好友並完成綁定後，你們的對話就會同步顯示在這裡。"}
              </Text>,
              true,
            )
          : null}
        {msgs.map((m, i) => {
          const prev = msgs[i - 1];
          const newDay = !prev || dayKey(prev.at) !== dayKey(m.at);
          return (
            <Fragment key={i}>
              {newDay ? chip(dayLabel(m.at)) : null}
              {mm.wrap(String(i), m.body, undefined, (onLong) =>
                m.dir === "out" ? (
                  theirs(
                    <View style={{ gap: 4 }}>
                      {/* 每一筆網址：可點的連結＋下面一張預覽圖卡（和真人聊天室的 LinkCard 同一個，杜杜龍 2026-12-18 參考 LINE）。 */}
                      {m.body.split("\n").map((u, j) => (
                        <View key={j} style={{ gap: 2 }}>
                          <Text accessibilityRole="link" onPress={() => void Linking.openURL(u)} onLongPress={onLong} style={{ fontSize: fs, lineHeight: fs + 6, color: cc.link, textDecorationLine: "underline" }}>
                            {hl(u, i)}
                          </Text>
                          <LinkCard url={u} />
                        </View>
                      ))}
                    </View>,
                    newDay || prev?.dir !== "out",
                    m.at,
                    i,
                    onLong,
                  )
                ) : (
                  <View onLayout={place(i)} style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "flex-end", gap: 6, paddingHorizontal: 10, marginTop: 6 }}>
                    <Text style={{ fontSize: 11, color: cc.meta }}>{clockLabel(m.at)}</Text>
                    <Pressable onLongPress={onLong} disabled={!onLong} delayLongPress={400} accessibilityHint="長按可以複製、分享" style={{ maxWidth: "72%", paddingHorizontal: 13, paddingVertical: 8, borderRadius: 18, backgroundColor: cc.mine }}>
                      <Text style={{ fontSize: fs, lineHeight: fs + 6, color: cc.mineInk }}>{hl(m.body, i)}</Text>
                    </Pressable>
                  </View>
                ),
              )}
            </Fragment>
          );
        })}
      </ScrollView>
      {mm.selecting ? mm.bar : find != null ? (
        <FindBar pos={lf.pos} total={lf.total} onOlder={() => lf.hop(1)} onNewer={() => lf.hop(-1)} onDate={() => setDateSheet(true)} />
      ) : (
      <View style={{ paddingVertical: 10, alignItems: "center", backgroundColor: cc.bar }}>
        <Text style={{ fontSize: 13, color: cc.hint }}>要跟 AI助理(LINE) 說話，請到 LINE 官方帳號「寰宇行動大學」</Text>
      </View>
      )}
      {dateSheet ? <DateJumpSheet onClose={() => setDateSheet(false)} onPick={lf.toDate} /> : null}
      {mm.menu}
    </View>
  );
}

const styles = StyleSheet.create({
  top: { paddingBottom: space.sm, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 5 },
});
