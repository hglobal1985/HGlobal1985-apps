/**
 * 還不能看的課，蓋在封面上的那一塊：鎖頭和原因、費用與資格、兩顆並排的按鈕（報名、輸入邀請碼）。
 * 按了就送出，可以復原；審核中的在這裡取消。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { CoursePage } from "@shared/watch/course.ts";
import type { JoinPage, JoinResult } from "@shared/walk/order.ts";
import { api, errorText, refresh, useApi } from "@kit/data";
import { go } from "@kit/layers";
import { useTheme } from "@kit/theme";
import { Button, EditSheet, Field, flashText, Icon, Pill, Text, undoBar, type UndoInfo } from "@kit/ui";

export function JoinMask({ page }: { page: CoursePage }) {
  const { c, sp, sz } = useTheme();
  const { card } = page;
  const { why, text } = card.gate;
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: sp(8), paddingHorizontal: sp(14), paddingTop: 6, paddingBottom: sp(12), backgroundColor: "rgba(0,0,0,.62)" }}>
      <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: sz(48) }}>
        <Icon name="lock-closed" size={24} color={c.textOnAccent} />
        <Text variant="headline" lines={2} style={{ color: c.textOnAccent, flexShrink: 1 }}>
          {why === "enroll" ? "報名後才能觀看" : text}
        </Text>
      </View>
      <Terms page={page} />
      {why === "login" ? <Actions left={<Button variant="register" fullWidth label={card.needsEnroll ? "登入後報名" : "登入後觀看"} onPress={() => go(`/gate?back=${encodeURIComponent(card.path)}`)} />} /> : null}
      {why === "enroll" || why === "pending" || (why === "rank" && card.needsEnroll) ? <Register page={page} /> : null}
    </View>
  );
}
/** 費用、資格、審核後開通。 */
function Terms({ page: { card } }: { page: CoursePage }) {
  const { sp } = useTheme();
  if (!card.needsEnroll) return null;
  const who = card.rank ? `限${card.rank.name}以上${card.presidentOk ? "（或會長）" : ""}` : card.inviteOnly ? "邀請制" : "所有會員都可以";
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: sp(6) }}>
      <Pill tone="gold" label={card.priceTba ? "費用還沒公布" : card.price ? `NT$ ${card.price.toLocaleString("en-US")}` : "免費"} />
      <Pill label={who} />
      {card.needsReview ? <Pill label="審核後開通" /> : null}
    </View>
  );
}
const Actions = ({ left, right }: { left: ReactNode; right?: ReactNode }) => (
  <View style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "center", gap: 10 }}>
    <View style={{ flex: 1, maxWidth: 260 }}>{left}</View>
    {right ? <View style={{ flex: 1, maxWidth: 260 }}>{right}</View> : null}
  </View>
);

function Register({ page }: { page: CoursePage }) {
  const { c } = useTheme();
  const { card } = page;
  const { data: join, reload } = useApi<JoinPage>(`/courses/${card.id}/join`);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState(false);
  const fresh = async () => {
    await refresh(`/courses/${card.id}`, "/orders", "/home");
    await reload();
  };
  const run = async (job: () => Promise<{ undo?: UndoInfo | null }>, say: string) => {
    setBusy(true);
    try {
      const { undo } = await job();
      await fresh();
      if (undo) undoBar(undo, fresh);
      else flashText(say);
    } catch (e) {
      flashText(errorText(e), "bad");
    } finally {
      setBusy(false);
    }
  };
  const order = join?.order;
  if (card.gate.why === "pending")
    return (
      <>
        <Desk list={order?.desk ?? join?.desk} />
        <Actions
          left={<Button variant="cancel" fullWidth label="報名審核中" sub="通過後會通知你" onPress={() => flashText(`${deskText(order?.desk ?? []) || "審核的人"}看過以後就會開通`, "plain")} />}
          right={order?.cancel ? <Button variant="secondary" fullWidth loading={busy} label="取消報名" onPress={() => void run(() => api("POST", `/orders/${order.id}/cancel`), "已取消報名")} /> : undefined}
        />
      </>
    );
  const send = (what: { code?: string }) => api<JoinResult>("POST", "/orders", { course: card.id, ...what });
  const no = join ? (join.can ? undefined : join.text || "現在還不能報名") : undefined;
  return (
    <>
      {card.needsReview ? <Desk list={join?.desk} /> : null}
      <Actions
        left={<Button variant="register" fullWidth loading={busy} disabled={!!no} label={no ? "目前不能報名" : card.needsReview ? "送出報名" : "免費報名"} onPress={() => void run(() => send({}), card.needsReview ? "報名已送出，等審核" : "報名成功，可以看了")} />}
        right={<Button variant="secondary" fullWidth label="輸入邀請碼" disabled={!join?.code} sub={join && !join.code ? "這門課沒有邀請碼" : undefined} onPress={() => setCode(true)} />}
      />
      {no ? (
        <Text variant="caption" center style={{ color: c.textOnAccent }}>
          {no}
        </Text>
      ) : null}
      {code ? <CodeSheet onClose={() => setCode(false)} send={send} done={fresh} /> : null}
    </>
  );
}
const deskText = (list: readonly string[] | undefined): string => (list?.length ? list.join("、") : "");
function Desk({ list }: { list: readonly string[] | undefined }) {
  const { c } = useTheme();
  return list ? (
    <Text variant="caption" center lines={2} style={{ color: c.textOnAccent }}>
      {`審核窗口：${deskText(list) || "寰宇總部"}`}
    </Text>
  ) : null;
}

function CodeSheet({ onClose, send, done }: { onClose: () => void; send: (what: { code: string }) => Promise<JoinResult>; done: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const text = code.trim();
  return (
    <EditSheet
      title="輸入邀請碼"
      dirty={!!text}
      saveLabel="確定"
      onClose={onClose}
      onSave={async () => {
        await send({ code: text });
        await done();
      }}
    >
      <Field label="邀請碼" value={code} onChange={setCode} autoFocus placeholder="邀請你的人給的那一組" max={40} />
    </EditSheet>
  );
}
