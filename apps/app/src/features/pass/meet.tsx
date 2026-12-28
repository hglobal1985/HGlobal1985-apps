/** 掃碼加好友（/me/pass/friend，杜杜龍 2026-12-28）：一打開就是鏡頭，下面是給對方掃的條碼。誰掃誰都可以，掃到就互為好友、互相訂閱，直接進聊天室。 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { api, errorText, useApi } from "@kit/data";
import { feel } from "@kit/feel";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { Card, EmptyState, ErrorView, flashText, fullUrl, Loading, LoadingRow, MemberOnly, QrCode, Screen, Text, undoBar, type UndoInfo } from "@kit/ui";
import { type ChatPeer, friendCodeOf, meetUrl } from "@shared/chat.ts";
import { homeChanged } from "../chat/home-store.ts";
import Scan from "../chat/scan";

type Met = { peer: ChatPeer; undo: UndoInfo | null };

export default function MeetPage() {
  const { viewAs } = useSession();
  return (
    <Screen title="掃碼加好友" up="/me/pass" gap={14}>
      <MemberOnly title="登入後就能掃碼加好友" icon="scan-outline">
        {viewAs ? <EmptyState icon="lock-closed-outline" title="用別人的身分看時，不能加好友" /> : <Both />}
      </MemberOnly>
    </Screen>
  );
}
function Both() {
  const { sp } = useTheme();
  const busy = useRef(false);
  const [wait, setWait] = useState(false);
  const scanned = async (text: string) => {
    if (busy.current) return;
    if (!friendCodeOf(text)) return flashText("這不是加好友的條碼，請對方也打開「掃碼加好友」這一頁", "bad");
    busy.current = true;
    setWait(true);
    try {
      const { peer, undo } = await api<Met>("POST", "/chat/meet", { code: text });
      feel("done");
      homeChanged();
      if (undo) undoBar(undo, homeChanged);
      else flashText(`你和${peer.name}已經是好友，也互相訂閱了`);
      go(`/chat/${peer.id}`, "replace");
    } catch (e) {
      feel("error");
      flashText(errorText(e), "bad");
      busy.current = false;
      setWait(false);
    }
  };
  return (
    <>
      <Text center bold>
        掃一下，雙方互加好友、互相訂閱
      </Text>
      <View style={{ width: "100%", maxWidth: 260, alignSelf: "center", gap: sp(8) }}>
        <Scan onCode={(t) => void scanned(t)} help="也可以請對方掃你下面這一張條碼。" />
        {wait ? <LoadingRow /> : null}
      </View>
      <Mine />
    </>
  );
}
function Mine() {
  const { sp, sz } = useTheme();
  const { data, fail, reload } = useApi<{ short: string }>("/chat/code", { fresh: 600 });
  if (!data) return fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <Loading />;
  return (
    <Card>
      <View style={{ alignItems: "center", gap: sp(8) }}>
        <Text variant="headline">或是給對方掃這一張</Text>
        <QrCode text={meetUrl(fullUrl("").replace(/\/$/, ""), data.short)} size={Math.min(sz(180), 260)} />
        <Text tone="muted" center>
          對方用手機的相機掃也可以
        </Text>
      </View>
    </Card>
  );
}
