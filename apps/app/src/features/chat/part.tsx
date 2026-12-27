/** 每一頁都在跑的聊天小程式：即時連線、還沒讀的數字、上方的新訊息提醒、手機通知點進來。畫面上平常什麼都沒有。 */
import { useCallback, useEffect, useRef } from "react";
import { refresh, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { reloadSession, useSession } from "@kit/session";
import { chatPreview, HQ_NAME, type ChatPacket } from "@shared/chat.ts";
import { newsOf, type NoticePulse } from "@shared/talk.ts";
import { PushWatch } from "@/features/notices/push-watch.tsx";
import { autoBind } from "../line/auto.ts";
import { badges } from "@/shell/slots.ts";
import { Banner, say, silence } from "./banner.tsx";
import { peerTitle } from "./core.ts";
import { PULSE, setUnread } from "./counts.ts";
import { homeUp, takeHome } from "./home-store.ts";
import { linked, startLive, watching } from "./live";
import { pump } from "./outbox.ts";
import { busyScreen, closePush, listenPush } from "./push-in";
import { nowRoom, roomKey, roomsUp, takeRooms } from "./room-store.ts";

function take(p: ChatPacket): void {
  takeHome(p);
  takeRooms(p);
  for (const e of p.list) {
    if (e.t === "list") continue;
    if (e.u !== undefined) setUnread(e.as ?? false, e.u);
    const key = `c-${e.c}-${"m" in e ? e.m.seq : 0}`;
    if (e.t === "fix") {
      silence(key);
      closePush(key);
    }
    if (e.t !== "msg" || e.m.mine || e.calm) continue;
    // 正在看那一間就不用提醒；全螢幕看影片時交給手機通知。
    if (busyScreen() || (watching() && nowRoom.get() === roomKey(e.c, e.as ?? false))) continue;
    say({ key, peer: e.peer, title: e.as ? `${peerTitle(e.peer)} → ${e.as === "sec" ? HQ_NAME : "中心"}` : peerTitle(e.peer), text: chatPreview(e.m), link: `/chat/${e.c}${e.as ? `?as=${e.as}` : ""}` });
  }
}
export default function ChatPart() {
  const { state, viewAs, viewer } = useSession();
  const on = !viewAs && !!viewer && state !== "guest";
  const live = linked.use();
  const { data } = useApi<NoticePulse>(on ? PULSE : null, { poll: live ? 60 : 30, fresh: 15 });

  // 用 LINE 登入過的，每天看一次有沒有還沒綁好的官方 LINE。
  useEffect(() => void (on && autoBind()), [on]);
  useEffect(() => {
    if (!on) return;
    return startLive({
      take,
      up: (v) => {
        homeUp(v);
        const now = nowRoom.get();
        if (now) roomsUp([now]);
        pump();
        void refresh(PULSE);
      },
      out: () => void reloadSession(),
    });
  }, [on, viewer?.id]);
  useEffect(() => (on ? listenPush({ open: go, fresh: () => void refresh(PULSE), nowRoom: () => nowRoom.get() }) : undefined), [on]);

  // 打開某一間：上方的提醒、手機通知列上同一間的都收掉。
  const room = nowRoom.use();
  useEffect(() => {
    if (!room) return;
    const cut = room.lastIndexOf(":");
    const link = cut < 0 ? `/chat/${room}` : `/chat/${room.slice(cut + 1)}?as=${room.slice(0, cut)}`;
    silence(link);
    closePush(link);
  }, [room]);
  // 分頁上的紅點、主畫面圖示上的數字。
  const n = on && data ? newsOf(data) : 0;
  useEffect(() => badges.set((b) => (b.chat === n ? b : { ...b, chat: n })), [n]);

  // 沒有即時連線、也沒開手機通知的人：靠這個小查詢發現有新的。打開 App 時就有的不算新的。
  const seen = useRef<{ who: string; say: string; last: string } | null>(null);
  const look = useCallback(
    (p: NoticePulse, who: string) => {
      const now = { who, say: p.say ? `${p.say.id}@${p.say.at}` : "", last: p.last?.id ?? "" };
      const was = seen.current;
      seen.current = now;
      if (was?.who !== who) return;
      const young = (at: string) => Date.now() - Date.parse(at) < 5 * 60_000;
      if (p.last && now.last !== was.last && young(p.last.at)) say({ key: p.last.id, title: p.last.title, text: p.last.body, link: p.last.link || "/chat?tab=notices" });
      if (!live && p.say && now.say !== was.say && young(p.say.at) && nowRoom.get() !== String(p.say.id)) say({ key: now.say, peer: { id: "", name: p.say.name, avatar: p.say.avatar, badge: null }, title: p.say.name, text: p.say.text, link: `/chat/${p.say.id}` });
    },
    [live],
  );
  useEffect(() => {
    if (data && viewer) look(data, viewer.id);
  }, [data, viewer, look]);
  return (
    <>
      {on ? <Banner /> : null}
      <PushWatch />
    </>
  );
}
