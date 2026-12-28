/**
 * 問 AI 講師（個人頁中間那一塊）：AI 讀完他講過的分享才回答，附上原本是哪一段說的。
 * 還沒有逐字稿的顯示灰色和原因；本人關掉的，別人看不到這一塊。
 */
import { useState } from "react";
import { View } from "react-native";
import { go } from "@kit/layers";
import { api, errorText, put, refresh } from "@kit/data";
import { useTheme } from "@kit/theme";
import { Button, Card, flashText, Icon, Menu, Press, Text } from "@kit/ui";
import { askRoom, SOON } from "@shared/asks.ts";
import { AskCard } from "./card.tsx";
import { type AskAt, askPath, newTalk, sendAsk, useDesk } from "./store.ts";
import { Asked, useBoard } from "./talk.tsx";

export type PersonAskProps = { /** 上台的人的編號。 */ personId: string; name: string };

export default function PersonAsk({ personId, name }: PersonAskProps) {
  const { sp } = useTheme();
  const at: AskAt = { kind: "person", id: personId, name };
  const path = askPath(at);
  const { data: board } = useBoard(at);
  const { going, last } = useDesk(path);
  const [busy, setBusy] = useState(false);
  if (!board || (board.off && !board.own)) return null;
  const turn = async (off: boolean) => {
    setBusy(true);
    try {
      await api("PUT", `${path}/off`, { off });
      put(path, { ...board, off, open: false });
      flashText(off ? "關掉了，大家現在不能問" : "打開了，大家可以問了", "good");
    } catch (e) {
      flashText(errorText(e), "bad");
    }
    await refresh(path, "/find");
    setBusy(false);
  };
  // 大家問過的只有本人和超級管理員看得到（杜杜龍 2026-12-28）：直接列在這一塊下面；其他人只有自己的，在聊天視窗裡看。
  const records = board.sees ? <Asked at={at} board={board} /> : null;
  const mine = !board.sees && board.items.some((x) => x.state === "done");
  if (board.off)
    return (
      <View style={{ gap: sp(12) }}>
        <Quiet title={`問 AI ${name}`} body="現在關著：大家不能問。">
          <Button size="small" variant="secondary" label="打開" loading={busy} onPress={() => void turn(false)} />
        </Quiet>
        {records}
      </View>
    );
  if (!board.reads)
    return (
      <View style={{ gap: sp(12) }}>
        <Quiet title={`問 AI ${name}`} body={board.barred ? `${board.barred}。` : board.more ? `他有 ${board.more} 場分享你還不能看，可以看以後就能問。` : `${SOON}。`}>
          {mine ? <Button size="small" variant="secondary" label="看我問過的" href={askRoom(personId)} /> : null}
        </Quiet>
        {records}
      </View>
    );
  const link = going ? "正在回答你的問題" : last ? "看剛剛的回答" : mine ? "我問過的" : "";
  return (
    <View style={{ gap: sp(12) }}>
      <AskCard
        at={at}
        board={board}
        title={`問 AI ${name}`}
        sub={`AI 讀完他的 ${board.reads} 場分享才回答`}
        placeholder={`想問${name}什麼？`}
        right={board.own ? <Menu label="問 AI 的設定" items={[{ icon: "eye-off-outline", label: "不要讓人問", sub: "隨時可以再打開", onPress: () => void turn(true) }]} /> : null}
        end={
          link ? (
            <Press label={link} href={askRoom(personId)} style={{ flexDirection: "row", alignItems: "center", gap: 2, minHeight: 44, paddingLeft: sp(8) }}>
              <Text variant="callout" bold tone="accent">
                {link}
              </Text>
              <Icon name="chevron-forward" size={16} />
            </Press>
          ) : null
        }
        onSend={(question) => {
          // 從這裡問的是新的話題；要接著聊，在打開的聊天視窗最下面問。
          newTalk(path);
          void sendAsk(at, question, null);
          go(askRoom(personId));
        }}
      />
      {records}
    </View>
  );
}
/** 現在不能問：灰色的一塊，寫清楚為什麼。 */
function Quiet({ title, body, children }: { title: string; body: string; children?: React.ReactNode }) {
  const { c, sp } = useTheme();
  return (
    <Card>
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(12) }}>
        <Icon name="ph-sparkle-fill" size={24} color={c.textMuted} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text bold tone="muted">
            {title}
          </Text>
          <Text variant="callout" tone="muted">
            {body}
          </Text>
        </View>
        {children}
      </View>
    </Card>
  );
}
