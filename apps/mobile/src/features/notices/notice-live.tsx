import { router, usePathname, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Animated, PanResponder, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { api, type NoticePulse } from "@/api/client";
import { noticeTarget } from "@/features/format";
import { closeShown, listenPush, type PushedMsg } from "@/lib/push-messages";
import { healPush } from "@/lib/web-push";
import { bump, onChatLast } from "@/state/notice-bus";
import { useSession } from "@/state/session";
import { useUiConfig } from "@/state/ui-config";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";

/** 多久問一次有沒有新通知（只在畫面開著時；手機通知有開的話，通知一到就馬上更新，不用等）。 */
const PULSE_MS = 60_000;
/** 橫幅停留多久。 */
const SHOW_MS = 6_000;
type Item = { title: string; body: string; link: string; chat: boolean };

/**
 * App 開著時的即時提醒（杜杜龍 2026-12-23「經常沒有跳出來通知」）：有新的通知或聊天，畫面上方滑下一條橫幅，點了直接過去，
 * 6 秒自動收起，也可以往上滑掉。以前 App 開著時完全沒有提醒，只有底部數字要等換頁才會變。
 * - 同一件事只提醒一次：手機通知交給畫面顯示的，就不會再跳系統通知（public/sw.js）；已經跳過系統通知的，這裡只更新數字。
 * - 正在看那一頁（同一個聊天室、聊天頁）就不跳。全螢幕看影片時不跳，改由系統通知顯示。
 * - 順便做兩件背景工作：檢查這支裝置的通知登記有沒有壞掉並自動修好（lib/web-push.ts healPush）、
 *   打開某一頁時把手機通知列上同一頁的通知收掉。
 * 只放在根版面一處。檢視身份（用別人的身份看畫面）時整個不作用。
 */
export function NoticeLive() {
  const { member } = useSession();
  return Platform.OS === "web" && member && !member.viewAs ? <Live key={member.sub} sub={member.sub} /> : null;
}

function Live({ sub }: { sub: string }) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const path = usePathname();
  const modes = useUiConfig().config.app.pushModes;
  const now = useRef({ path, modes });
  now.current = { path, modes };
  const [item, setItem] = useState<Item | null>(null);
  const [open, setOpen] = useState(false);
  const y = useRef(new Animated.Value(-260)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 已經提醒過的（編號），手機通知和每分鐘小查詢兩邊都會看到同一則。 */
  const seen = useRef(new Set<string>());

  const hide = useCallback(() => setOpen(false), []);
  const show = useCallback((x: Item) => {
    setItem(x);
    setOpen(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setOpen(false), SHOW_MS);
  }, []);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  useEffect(() => {
    Animated.timing(y, { toValue: open ? 0 : -260, duration: 240, useNativeDriver: false }).start(({ finished }) => finished && !open && setItem(null));
  }, [open, y]);

  /** 正在看的就是這一頁：不用跳。 */
  const watching = useCallback((link: string) => {
    const p = link.split(/[?#]/)[0] ?? "";
    return now.current.path === "/notices" || now.current.path === p;
  }, []);

  // 手機通知到了、點了系統通知（背景程式 sw.js 傳來）。
  useEffect(
    () =>
      listenPush({
        push: (m: PushedMsg, shown) => {
          const chat = m.kind === "chat";
          if (m.kind !== "test") bump(chat ? "chat" : "notices");
          const again = !!m.id && seen.current.has(m.id);
          if (m.id) seen.current.add(m.id);
          if (chat) seen.current.add(`${m.link.split("?")[0]}@${Math.floor(Date.now() / 90_000)}`);
          if (shown) {
            if (watching(m.link)) closeShown((n) => n.link === m.link);
            return true;
          }
          if (document.fullscreenElement) return false; // 全螢幕看影片：橫幅看不到，讓系統通知顯示
          if (!again && !watching(m.link)) show({ title: m.title, body: m.body, link: m.link, chat });
          return true;
        },
        open: (link) => {
          setOpen(false);
          bump("chat");
          bump("notices");
          router.push(noticeTarget(link) as Href);
          return true;
        },
      }),
    [show, watching],
  );

  // 每分鐘問一次有沒有新通知（沒開手機通知的人也看得到橫幅）；回到畫面時馬上問。
  const base = useRef<{ n: number; id: string; at: string } | null>(null);
  useEffect(() => {
    let off = false;
    let asked = 0;
    const ask = async () => {
      if (document.visibilityState !== "visible" || Date.now() - asked < 15_000) return;
      asked = Date.now();
      const r = await api<NoticePulse>("GET", "/notifications/pulse").catch(() => null);
      if (!r || off) return;
      const old = base.current;
      base.current = { n: r.n, id: r.last?.id ?? "", at: r.last?.at ?? old?.at ?? "" };
      if (!old) return; // 剛打開 App：本來就沒看的不跳，底部數字會顯示
      if (old.n !== r.n || old.id !== base.current.id) bump("notices");
      const x = r.last;
      if (!x || x.id === old.id || x.at <= old.at) return;
      const id = `n-${x.id}`;
      if (seen.current.has(id) || now.current.modes[x.type] === "off" || watching(x.link) || document.fullscreenElement) return;
      seen.current.add(id);
      const more = r.n - old.n;
      show(more >= 3 ? { title: `你有 ${more} 則新通知`, body: x.title, link: "/notices", chat: false } : { title: x.title, body: x.body, link: x.link || "/notices", chat: false });
    };
    const first = setTimeout(() => void ask(), 5_000); // 開站先讓畫面載入，不搶網路
    const t = setInterval(() => void ask(), PULSE_MS);
    const back = () => void ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      off = true;
      clearTimeout(first);
      clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [show, watching]);

  // 新的聊天訊息（未讀數的 30 秒小查詢帶回來的最新一則）。手機通知剛提醒過同一個聊天室就不再跳。
  useEffect(
    () =>
      onChatLast((l) => {
        const link = `/chat/${l.conv}`;
        const slot = Math.floor(Date.now() / 90_000);
        if (seen.current.has(`${link}@${slot}`) || seen.current.has(`${link}@${slot - 1}`) || watching(link) || document.fullscreenElement) return;
        show({ title: l.name, body: l.text, link, chat: true });
      }),
    [show, watching],
  );

  // 打開某一頁：手機通知列上「去同一頁」的通知收掉。
  useEffect(() => {
    closeShown((n) => (n.link.split(/[?#]/)[0] ?? "") === path);
    setOpen(false);
  }, [path]);

  // 通知登記自動檢查與修復：打開 App 後、之後每次回到畫面（一小時內做過就不再做）。
  useEffect(() => {
    let at = 0;
    const run = () => {
      if (document.visibilityState !== "visible" || Date.now() - at < 3600_000) return;
      at = Date.now();
      void healPush(sub).then((r) => r === "lost" && bump("lost"));
    };
    const t = setTimeout(run, 8_000);
    document.addEventListener("visibilitychange", run);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", run);
    };
  }, [sub]);

  // 往上滑掉。
  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_e, g) => Math.abs(g.dy) > 8,
      onPanResponderMove: (_e, g) => y.setValue(Math.min(0, g.dy)),
      onPanResponderRelease: (_e, g) => (g.dy < -30 ? hide() : Animated.spring(y, { toValue: 0, useNativeDriver: false }).start()),
      onPanResponderTerminate: () => Animated.spring(y, { toValue: 0, useNativeDriver: false }).start(),
    }),
  ).current;

  if (!item) return null;
  return (
    <Animated.View {...pan.panHandlers} accessibilityLiveRegion="polite" pointerEvents={open ? "box-none" : "none"} style={[styles.wrap, { touchAction: "none" } as object, { top: insets.top + space.sm, transform: [{ translateY: y }] }]}>
      <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.accent }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${item.chat ? "新訊息" : "新通知"}：${item.title}，點一下查看`}
          onPress={() => {
            hide();
            router.push(noticeTarget(item.link) as Href);
          }}
          style={styles.main}
        >
          <View style={[styles.icon, { backgroundColor: c.accentSoft }]}>
            <Icon name={item.chat ? "chatbubble-ellipses" : "notifications"} size={24} color={c.accentText} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="body" numberOfLines={1} style={{ fontWeight: "800" }}>
              {item.title}
            </AppText>
            {item.body ? (
              <AppText variant="callout" tone="muted" numberOfLines={2}>
                {item.body}
              </AppText>
            ) : null}
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="收起這則提醒" onPress={hide} style={styles.close}>
          <Icon name="close" size={22} color={c.textMuted} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: space.md, right: space.md, zIndex: 3200, alignItems: "center" },
  card: { width: "100%", maxWidth: 560, flexDirection: "row", alignItems: "center", borderRadius: radius.lg + 4, borderWidth: 1.5, shadowColor: "#000", shadowOpacity: 0.22, shadowRadius: 16, shadowOffset: { width: 0, height: 5 }, elevation: 10 },
  main: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, paddingLeft: space.md },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" },
  close: { width: minTouch, height: minTouch, alignItems: "center", justifyContent: "center" },
});
