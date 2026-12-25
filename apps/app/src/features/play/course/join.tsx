/**
 * 還不能看的課，蓋在封面上的那一塊。由上往下：鎖頭＋標題 → 費用、資格、報名以後會怎樣（一列膠囊）→ 審核窗口 → 並排兩顆按鈕。
 * 杜杜龍定的（docs/rules/registration-access.md）：按鈕一律寫「免費報名」，金額只當「原價」；
 * 不能報名、沒有邀請碼時按鈕留在原位、灰色，原因看膠囊；按了就送出，可以復原。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { CourseCard } from "@shared/content.ts";
import { UPGRADING_HINT, UPGRADING_TITLE } from "@shared/errors.ts";
import { GATE_TEXT } from "@shared/gate.ts";
import { priceText } from "@shared/text.ts";
import type { CoursePage } from "@shared/watch/course.ts";
import type { JoinPage, JoinResult } from "@shared/walk/order.ts";
import { api, errorText, refresh, useApi } from "@kit/data";
import { go, useLayer } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, flashText, Icon, Pill, PillRow, SheetRow, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";

/** 要報名的課一律「報名後才能觀看」；身分不合、還沒登入的寫真正的原因。 */
function titleOf({ needsEnroll, gate: { why, text } }: CourseCard): string {
  if (why === "pending") return "審核通過後才能觀看";
  return needsEnroll && canAsk(why, text) ? "報名後才能觀看" : text;
}
/** 差的只是報名或獎銜（不是身分不合）：報名的按鈕要留在這裡。 */
const canAsk = (why: CourseCard["gate"]["why"], text: string): boolean => why === "enroll" || why === "rank" || (why === "login" && text !== GATE_TEXT.login);
function termsOf(x: CourseCard): string[] {
  const who = x.inviteOnly ? "邀請制" : x.rank ? `限${x.rank.name}以上${x.presidentOk ? "或會長" : ""}` : "所有會員可報名";
  return x.priceTba ? ["費用公布後開放", who] : [priceText(x.price), who, x.needsReview ? "審核後開通" : "有更新會通知"].filter(Boolean);
}

export function JoinMask({ page: { card } }: { page: CoursePage }) {
  const { c, sp, sz } = useTheme();
  const { state } = useSession();
  const { why, text } = card.gate;
  const login = () => go(`/gate?back=${encodeURIComponent(card.path)}`);
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: sp(8), paddingHorizontal: sp(14), paddingTop: 6, paddingBottom: sp(12), backgroundColor: "rgba(0,0,0,.62)" }}>
      <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: sz(48) }}>
        <Icon name="lock-closed" size={24} color={c.textOnAccent} />
        <Text variant="headline" lines={2} style={{ color: c.textOnAccent, flexShrink: 1 }}>
          {titleOf(card)}
        </Text>
      </View>
      {card.needsEnroll && why !== "busy" ? (
        <PillRow style={{ justifyContent: "center", gap: 6 }}>
          {termsOf(card).map((t, i) => (
            <Pill key={t} label={t} tone={i ? "muted" : "gold"} />
          ))}
        </PillRow>
      ) : null}
      {card.needsEnroll && (why === "pending" || canAsk(why, text)) ? <Join card={card} guest={state === "guest"} unknown={state === "unknown"} onLogin={login} /> : why === "login" ? <Two left={<Button variant="register" fullWidth label={card.needsEnroll ? "登入後免費報名" : "登入後觀看"} onPress={login} />} /> : null}
    </View>
  );
}
const Two = ({ left, right }: { left: ReactNode; right?: ReactNode }) => (
  <View style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "center", gap: 10 }}>
    <View style={{ flex: 1, maxWidth: 260 }}>{left}</View>
    {right ? <View style={{ flex: 1, maxWidth: 260 }}>{right}</View> : null}
  </View>
);

type Doing = "" | "join" | "code" | "cancel";
/** guest＝沒登入，按了先登入；unknown＝會員中心還沒回答他是誰，不可以叫他登入。 */
function Join({ card, guest, unknown, onLogin }: { card: CourseCard; guest: boolean; unknown: boolean; onLogin: () => void }) {
  const { data: join, reload } = useApi<JoinPage>(`/courses/${card.id}/join`);
  const [doing, setDoing] = useState<Doing>("");
  /** 輸入邀請碼的那一列；打到一半收起來，再打開字還在。 */
  const [asking, setAsking] = useState(false);
  const [typed, setTyped] = useState("");
  const [see, setSee] = useState(false);
  const [error, setError] = useState("");
  const order = join?.order;
  const fresh = async () => {
    await refresh(`/courses/${card.id}`, "/orders", "/home");
    await reload();
  };
  const run = async (what: Exclude<Doing, "">, job: () => Promise<{ undo?: UndoInfo | null }>, said: string) => {
    setDoing(what);
    setError("");
    try {
      const { undo } = await job();
      await fresh();
      if (undo) undoBar(undo, fresh);
      else flashText(said);
    } catch (e) {
      if (what === "code") setError(errorText(e));
      else flashText(errorText(e), "bad");
    } finally {
      setDoing("");
    }
  };
  const send = (code?: string) => run(code ? "code" : "join", () => api<JoinResult>("POST", "/orders", { course: card.id, ...(code ? { code } : {}) }), card.needsReview && !code ? "報名已送出，等審核" : "報名成功，可以看了");
  const code = asking ? <Code text={typed} onText={setTyped} busy={doing === "code"} error={error} onClose={() => setAsking(false)} onSend={(v) => void send(v)} /> : null;

  if (card.gate.why === "pending")
    return (
      <>
        <Two
          left={<Button variant="cancel" fullWidth icon="time-outline" label="報名審核中" sub="（點擊查看）" onPress={() => setSee(true)} />}
          right={order?.cancel ? <Button variant="secondary" fullWidth loading={doing === "cancel"} disabled={!!doing} label="取消報名" onPress={() => void run("cancel", () => api("POST", `/orders/${order.id}/cancel`), "已取消報名")} /> : undefined}
        />
        {code}
        {see ? <Waiting card={card} desk={order?.desk} onClose={() => setSee(false)} onCode={join?.code ? () => setAsking(true) : undefined} /> : null}
      </>
    );
  // 原因已經寫在膠囊上的（獎銜、費用）不用再說一次；其他的寫在按鈕下面。
  const shut = card.priceTba ? "尚未開放報名" : card.gate.why === "rank" || join?.can === false ? "目前不能報名" : "";
  const none = card.inviteOnly && join?.code !== false ? undefined : "這門課沒有邀請碼";
  const left = unknown ? (
    <Button variant="secondary" fullWidth disabled label={UPGRADING_TITLE} sub={UPGRADING_HINT} />
  ) : guest ? (
    <Button variant="register" fullWidth label="登入後免費報名" onPress={onLogin} />
  ) : shut ? (
    <Button variant="secondary" fullWidth disabled label={shut} />
  ) : (
    <Button variant="register" fullWidth loading={doing === "join"} disabled={!!doing} label="免費報名" onPress={() => void send()} />
  );
  return (
    <>
      {card.needsReview && join && !guest && !shut ? <Line text={`審核窗口：${join.desk.join("、") || "寰宇總部"}`} /> : null}
      <Two left={left} right={<Button variant="secondary" fullWidth label="輸入邀請碼" sub={none} disabled={!!none || !!doing || unknown || !join?.code} onPress={guest ? onLogin : () => setAsking((v) => !v)} />} />
      {!guest && !unknown && shut && join?.text && card.gate.why === "enroll" && !card.priceTba ? <Line text={join.text} /> : null}
      {code}
    </>
  );
}
function Line({ text }: { text: string }) {
  const { c } = useTheme();
  return (
    <Text variant="caption" center lines={2} style={{ color: c.textOnAccent }}>
      {text}
    </Text>
  );
}

/** 按返回只會收起來，不會離開這一頁。 */
function Code({ text, onText, busy, error, onClose, onSend }: { text: string; onText: (v: string) => void; busy: boolean; error: string; onClose: () => void; onSend: (code: string) => void }) {
  const { sp } = useTheme();
  useLayer(true, onClose);
  const ready = !busy && !!text.trim();
  return (
    <>
      <View style={{ alignSelf: "stretch", flexDirection: "row", justifyContent: "center", gap: sp(8) }}>
        <View style={{ flex: 1, maxWidth: 420 }}>
          <Field value={text} onChange={(v) => onText(v.slice(0, 40))} placeholder="請輸入邀請碼" autoFocus onEnter={() => ready && onSend(text.trim())} />
        </View>
        <Button label="確定" loading={busy} disabled={!ready} onPress={() => onSend(text.trim())} />
      </View>
      <Line text={error || "邀請碼正確就不用審核，直接開通"} />
    </>
  );
}
/** 按「報名審核中」：只寫原價和由誰審核（杜杜龍 2026-12-14）。 */
function Waiting({ card, desk, onClose, onCode }: { card: CourseCard; desk: readonly string[] | undefined; onClose: () => void; onCode?: () => void }) {
  return (
    <BottomSheet title="報名審核中" subtitle="審核通過會馬上通知你" onClose={onClose}>
      {card.price === null ? null : <SheetRow icon="pricetag-outline" title={priceText(card.price)} subtitle="課程原價" />}
      <SheetRow icon="shield-checkmark-outline" title={desk?.join("、") || "寰宇總部"} subtitle="審核窗口人員" />
      {onCode ? <GotCode onCode={onCode} /> : null}
    </BottomSheet>
  );
}
function GotCode({ onCode }: { onCode: () => void }) {
  const close = useSheetDismiss();
  return <SheetRow icon="ph-key" title="拿到邀請碼了" subtitle="輸入以後馬上開通，不用再等審核" chevron onPress={() => close(onCode)} />;
}
