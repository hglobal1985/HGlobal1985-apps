/**
 * 掃碼加好友（/me/pass/friend，杜杜龍 2026-12-28）：一打開就是鏡頭，下面是給對方掃的條碼：有上傳 Am-Card 就是那一張，沒有才用系統的。
 * 誰掃誰都可以，掃到就互為好友、互相訂閱，直接進聊天室。夫妻是同一張條碼，掃到會請他選是哪一位。
 */
import { useRef, useState } from "react";
import { View } from "react-native";
import { api, errorText, RequestError, useApi } from "@kit/data";
import { feel } from "@kit/feel";
import { go } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Card, EmptyState, ErrorView, flashText, fullUrl, Loading, LoadingRow, MemberOnly, PersonRow, QrCode, QrPhoto, Screen, Text, useSheetDismiss, undoBar, type UndoInfo } from "@kit/ui";
import { type ChatPeer, meetUrl } from "@shared/chat.ts";
import type { Card as Person } from "@shared/member.ts";
import { homeChanged } from "../chat/home-store.ts";
import Scan from "../chat/scan";
import { useMyCode } from "./am-card.tsx";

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
  const [two, setTwo] = useState<{ code: string; list: Person[] } | null>(null);
  const scanned = async (text: string, pick?: string) => {
    if (busy.current) return;
    busy.current = true;
    setWait(true);
    try {
      const { peer, undo } = await api<Met>("POST", "/chat/meet", { code: text, pick });
      feel("done");
      homeChanged();
      if (undo) undoBar(undo, homeChanged);
      else flashText(`你和${peer.name}已經是好友，也互相訂閱了`);
      go(`/chat/${peer.id}`, "replace");
    } catch (e) {
      const list = e instanceof RequestError && e.code === "couple" ? (e.more.list as Person[] | undefined) : undefined;
      if (list?.length) {
        setWait(false);
        return setTwo({ code: text, list });
      }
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
      {two ? (
        <BottomSheet
          title="這是夫妻共用的條碼，請選是哪一位"
          onClose={() => {
            busy.current = false;
            setTwo(null);
          }}
        >
          <Two
            list={two.list}
            onPick={(id) => {
              busy.current = false;
              void scanned(two.code, id);
            }}
          />
        </BottomSheet>
      ) : null}
    </>
  );
}
function Two({ list, onPick }: { list: Person[]; onPick: (id: string) => void }) {
  const close = useSheetDismiss();
  return (
    <>
      {list.map((x) => (
        <PersonRow key={x.id} person={x} size={64} onPress={() => close(() => onPick(x.id))} />
      ))}
    </>
  );
}
function Mine() {
  const { sp, sz } = useTheme();
  const { data, fail, reload } = useApi<{ short: string }>("/chat/code", { fresh: 600 });
  const mine = useMyCode();
  const size = Math.min(sz(mine?.photo ? 220 : 180), 260);
  if (!mine) return <Loading />;
  if (!data && !mine.photo) return fail ? <ErrorView compact fail={fail} onRetry={() => void reload()} /> : <Loading />;
  return (
    <Card>
      <View style={{ alignItems: "center", gap: sp(8) }}>
        <Text variant="headline">或是給對方掃這一張</Text>
        {mine.photo ? <QrPhoto src={mine.photo} size={size} /> : <QrCode text={meetUrl(fullUrl("").replace(/\/$/, ""), data!.short)} size={size} />}
        <Text tone="muted" center>
          {mine.photo ? "請對方在行動大學打開「掃碼加好友」來掃" : "對方用手機的相機掃也可以"}
        </Text>
      </View>
    </Card>
  );
}
