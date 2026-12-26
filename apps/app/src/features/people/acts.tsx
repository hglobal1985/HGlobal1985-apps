/** 個人頁的三顆按鈕：聊天、訂閱（旁邊有人數）、Line 儲存櫃。用不了的照樣顯示、變灰色，下面一行寫原因。 */
import { useState } from "react";
import { View } from "react-native";
import { api, errorText, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, flashText, Icon, type IconName, Press, Spinner, Text } from "@kit/ui";
import type { PersonPage } from "@shared/people.ts";
import { count } from "@shared/text.ts";
import { useFollow } from "../find/follow.tsx";

export function Acts({ d, url, onFans }: { d: PersonPage; url: string; onFans: () => void }) {
  const { sp, big } = useTheme();
  const { viewer } = useSession();
  const [busy, setBusy] = useState(false);
  const follow = useFollow({ kind: "channel", id: d.who.id, follow: d.follow, path: url });
  const { id, name, code } = d.who;
  /** 有關係的（好友、同中心、上線下線、聊過）直接聊；還沒有的先成為好友，按一次就好。 */
  const talk = async () => {
    if (!viewer) return void askLogin("登入後就能聊天", "直接在這裡傳訊息、照片和檔案。");
    setBusy(true);
    try {
      const x = await api<{ can: boolean }>("GET", withQuery("/chat/friends", { id }));
      if (!x.can) {
        await api("POST", "/chat/friends", { id });
        flashText(`已經和${name}成為好友`, "good");
      }
      go(`/chat/${id}`);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const away = !d.joined;
  const why = away ? "他還沒有加入行動大學，現在只看得到他上台的分享。" : d.cloud.n ? "" : d.cloud.why;
  return (
    <View style={{ gap: sp(8) }}>
      <View style={{ flexDirection: big ? "column" : "row", gap: sp(8) }}>
        <Act icon="chatbubble-ellipses-outline" label="聊天" main off={away || d.me} busy={busy} onPress={() => void talk()} />
        <Act icon={d.follow.on ? "notifications" : "notifications-outline"} label={d.follow.on ? "已訂閱" : "訂閱"} n={d.follow.n} on={d.follow.on} off={away || d.me} onPress={follow} />
        <Act icon="folder-open-outline" label="Line 儲存櫃" n={d.cloud.n} off={!d.cloud.n || !code} href={code ? `/${code}/LINE` : undefined} />
      </View>
      {why ? (
        <Text variant="callout" tone="muted">
          {why}
        </Text>
      ) : null}
      {d.follow.n ? (
        <Press label="看有誰訂閱" onPress={onFans} style={{ alignSelf: "flex-start", minHeight: 40, justifyContent: "center" }}>
          <Text variant="callout" bold tone="accent">
            {count(d.follow.n)} 人訂閱 ›
          </Text>
        </Press>
      ) : null}
    </View>
  );
}
type ActProps = { icon: IconName; label: string; n?: number; /** 最主要的那一顆：深綠底。 */ main?: boolean; on?: boolean; off?: boolean; busy?: boolean; onPress?: () => void; href?: string };
/** 圖示在上、字在下：三顆排成一列，手機上每一顆都放得下。 */
function Act({ icon, label, n, main, on, off, busy, onPress, href }: ActProps) {
  const { c, look, sz, sp, big } = useTheme();
  const ink = off ? c.textMuted : main ? c.textOnAccent : c.accentText;
  return (
    <Press
      label={n ? `${label}，${n}` : label}
      aria-pressed={on}
      disabled={off || busy}
      onPress={onPress}
      href={off ? undefined : href}
      style={{
        flex: big ? undefined : 1,
        minHeight: sz(66),
        paddingHorizontal: sp(4),
        gap: 3,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: look.button.radius,
        borderWidth: 1.5,
        borderColor: off ? c.border : c.accent,
        backgroundColor: off ? c.surfaceMuted : main ? c.accent : on ? c.accentSoft : c.surface,
      }}
    >
      {busy ? <Spinner size={22} color={ink} /> : <Icon name={icon} size={22} color={ink} />}
      <Text variant="callout" bold lines={1} style={{ color: ink }}>
        {label}
        {n ? ` ${count(n)}` : ""}
      </Text>
    </Press>
  );
}
