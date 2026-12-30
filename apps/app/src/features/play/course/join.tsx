/**
 * 還不能看的課，蓋在封面上的那一塊。由上往下：鎖頭＋標題 → 費用、資格（一列膠囊）→ 1、2、3 步（杜杜龍 2026-12-30：越短越好）→ 並排兩顆按鈕。
 * 杜杜龍定的（docs/old-rules/registration-access.md）：按鈕一律寫「免費報名」，金額只當「原價」；
 * 獎銜、身分不合的不放按鈕，只寫原因；有開邀請碼的課才多一顆「輸入邀請碼」（杜杜龍 2026-12-27）；按了就送出，可以復原。
 */
import { type ReactNode, useState } from "react";
import { View } from "react-native";
import type { CourseCard } from "@shared/content.ts";
import { UPGRADING_HINT, UPGRADING_TITLE } from "@shared/errors.ts";
import { priceText } from "@shared/text.ts";
import type { CoursePage } from "@shared/watch/course.ts";
import { canAsk, joinSteps, maskTerms, maskTitle, type Solve } from "@shared/watch/mask.ts";
import type { JoinPage, JoinResult } from "@shared/walk/order.ts";
import { api, errorText, refresh, useApi } from "@kit/data";
import { go, useLayer } from "@kit/layers";
import { useSession } from "@kit/session";
import { useTheme } from "@kit/theme";
import { BottomSheet, Button, Field, flashFail, flashText, Icon, lazyPart, Pill, PillRow, SheetRow, Steps, Text, undoBar, type UndoInfo, useSheetDismiss } from "@kit/ui";

export function JoinMask({ page: { card, solve } }: { page: CoursePage }) {
  const { c, sp, sz } = useTheme();
  const { state } = useSession();
  const { why } = card.gate;
  const terms = maskTerms(card);
  const login = () => go(`/gate?back=${encodeURIComponent(card.path)}`);
  // 伺服器照訪客算的「請先登入」：還不知道是誰（舊版網站的登入正在換新的）的時候不可以拿來畫。
  const who = why === "login" && state === "unknown";
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: sp(8), paddingHorizontal: sp(14), paddingTop: 6, paddingBottom: sp(12), backgroundColor: "rgba(0,0,0,.62)" }}>
      <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, paddingHorizontal: sz(48) }}>
        <Icon name="lock-closed" size={24} color={c.textOnAccent} />
        <Text variant="headline" lines={2} style={{ color: c.textOnAccent, flexShrink: 1 }}>
          {who ? "正在認你是誰" : maskTitle(card)}
        </Text>
      </View>
      {terms.length ? (
        <PillRow style={{ justifyContent: "center", gap: 6 }}>
          {terms.map((t, i) => (
            <Pill key={t} label={t} tone={i ? "muted" : "gold"} />
          ))}
        </PillRow>
      ) : null}
      {who ? null : card.needsEnroll && (why === "pending" || canAsk(card)) ? <Join card={card} guest={state === "guest"} unknown={state === "unknown"} onLogin={login} /> : why === "login" ? (
        <>
          {solve ? <Steps dark list={solve.steps} /> : null}
          <Two left={<Button variant="register" fullWidth label={card.needsEnroll ? "登入後免費報名" : "登入後觀看"} onPress={login} />} />
        </>
      ) : solve ? <HowTo solve={solve} /> : null}
    </View>
  );
}
/** 看不到的時候可以怎麼辦：1、2、3，和一顆直接帶他去的按鈕。 */
function HowTo({ solve: { steps, say, key } }: { solve: Solve }) {
  return (
    <>
      {steps.length ? <Steps dark list={steps} /> : null}
      {say ? <Line text={say} lines={3} /> : null}
      {key ? <Two left={<Button variant="register" fullWidth label={key.label} onPress={() => go(key.href)} />} /> : null}
    </>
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
      else flashFail(e);
    } finally {
      setDoing("");
    }
  };
  const send = (code?: string) => run(code ? "code" : "join", () => api<JoinResult>("POST", "/orders", { course: card.id, ...(code ? { code } : {}) }), card.needsReview && !code ? "報名已送出，等審核" : "報名成功，可以看了");
  const code = asking ? <Code text={typed} onText={setTyped} busy={doing === "code"} error={error} onClose={() => setAsking(false)} onSend={(v) => void send(v)} /> : null;

  if (card.gate.why === "pending")
    return (
      <>
        <Steps dark list={joinSteps(card, join?.desk ?? [])} />
        <Two
          left={<Button variant="cancel" fullWidth icon="time-outline" label="報名審核中" sub="（點擊查看）" onPress={() => setSee(true)} />}
          right={order?.cancel ? <Button variant="secondary" fullWidth loading={doing === "cancel"} disabled={!!doing} label="取消報名" onPress={() => void run("cancel", () => api("POST", `/orders/${order.id}/cancel`), "已取消報名")} /> : undefined}
        />
        {code}
        {see ? <Waiting card={card} desk={order?.desk} onClose={() => setSee(false)} onCode={join?.code ? () => setAsking(true) : undefined} /> : null}
      </>
    );
  // 原因已經寫在膠囊上的（獎銜、費用）不用再說一次；其他的寫在按鈕下面。
  const shut = card.priceTba ? "尚未開放報名" : join?.can === false ? "目前不能報名" : "";
  const none = join?.code === false ? "這門課沒有邀請碼" : undefined;
  const left = unknown ? (
    <Button variant="secondary" fullWidth disabled label={UPGRADING_TITLE} sub={UPGRADING_HINT} />
  ) : guest ? (
    <Button variant="register" fullWidth label="登入後免費報名" onPress={onLogin} />
  ) : shut ? (
    <Button variant="secondary" fullWidth disabled label={shut} />
  ) : (
    <Button variant="register" fullWidth loading={doing === "join"} disabled={!!doing} label="免費報名" onPress={() => void send()} />
  );
  const steps = guest || unknown || shut || !join ? [] : joinSteps(card, join.desk);
  return (
    <>
      {steps.length ? <Steps dark list={steps} /> : null}
      <Two left={left} right={card.codeOn ? <Button variant="secondary" fullWidth label="輸入邀請碼" sub={none} disabled={!!none || !!doing || unknown || !join?.code} onPress={guest ? onLogin : () => setAsking((v) => !v)} /> : undefined} />
      {!guest && !unknown && shut && join?.text && card.gate.why === "enroll" && !card.priceTba ? <Line text={join.text} /> : null}
      {code}
    </>
  );
}
function Line({ text, lines = 2 }: { text: string; lines?: number }) {
  const { c } = useTheme();
  return (
    <Text variant="caption" center lines={lines} style={{ color: c.textOnAccent }}>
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
const PushRow = lazyPart(() => import("./push-row.tsx"));
/** 按「報名審核中」：只寫原價和由誰審核（杜杜龍 2026-12-14）。 */
function Waiting({ card, desk, onClose, onCode }: { card: CourseCard; desk: readonly string[] | undefined; onClose: () => void; onCode?: () => void }) {
  return (
    <BottomSheet title="報名審核中" subtitle="審核通過會馬上通知你" onClose={onClose}>
      <PushRow />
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
