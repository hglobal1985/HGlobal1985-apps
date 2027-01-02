/** 個人頁的按鈕：聊天、Line 儲存櫃，最右邊是全站同一顆訂閱鈴鐺（幾人訂閱在上面的資訊卡）。用不了的照樣顯示、變灰色，下面一行寫原因。 */
import { useState } from "react";
import { View } from "react-native";
import { api, withQuery } from "@kit/data";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { askLogin, flashFail, flashText, Icon, type IconName, Press, Spinner, Text } from "@kit/ui";
import type { PersonPage } from "@shared/people.ts";
import { count } from "@shared/text.ts";
import { FollowButton } from "../find/follow.tsx";

export function Acts({ d, url }: { d: PersonPage; url: string }) {
  const { sp, big } = useTheme();
  const { viewer } = useSession();
  const [busy, setBusy] = useState(false);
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
      flashFail(e);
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
        <Act icon="folder-open-outline" label="Line 儲存櫃" n={d.cloud.n} off={!d.cloud.n || !code} href={code ? `/${code}/LINE` : undefined} />
        <FollowButton kind="channel" id={d.who.id} follow={d.follow} path={url} off={d.me ? "不能訂閱自己" : away ? "他還沒有加入行動大學，不能訂閱" : undefined} />
      </View>
      {why ? (
        <Text variant="callout" tone="muted">
          {why}
        </Text>
      ) : null}
    </View>
  );
}
type ActProps = { icon: IconName; label: string; n?: number; /** 最主要的那一顆：深綠底。 */ main?: boolean; off?: boolean; busy?: boolean; onPress?: () => void; href?: string };
/** 圖示在上、字在下：排成一列，手機上每一顆都放得下。 */
function Act({ icon, label, n, main, off, busy, onPress, href }: ActProps) {
  const { c, look, sz, sp, big } = useTheme();
  const ink = off ? c.textMuted : main ? c.textOnAccent : c.accentText;
  return (
    <Press
      label={n ? `${label}，${n}` : label}
      disabled={off || busy}
      onPress={onPress}
      href={off ? undefined : href}
      style={{
        // 字多的寬一點：「Line 儲存櫃 36」才不會被切掉。
        ...(big ? null : { flexGrow: 1, flexShrink: 1, flexBasis: "auto" }),
        minHeight: sz(66),
        paddingHorizontal: sp(4),
        gap: 3,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: look.button.radius,
        borderWidth: 1.5,
        borderColor: off ? c.border : c.accent,
        backgroundColor: off ? c.surfaceMuted : main ? c.accent : c.surface,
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
